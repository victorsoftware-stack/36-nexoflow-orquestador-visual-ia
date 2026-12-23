import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  workflows,
  workflowRuns,
  nodeExecutions,
  userCredentials,
  auditLogs,
} from "@/db/schema";
import {
  getAuthContext,
  canAccessWorkflow,
  checkCsrfOrigin,
} from "@/lib/auth";
import { decryptSecret, redactSecrets } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { executeWorkflowGraph } from "@/engine/executor";
import type { WorkflowGraph } from "@/engine/types";

const runSchema = z.object({
  input: z.record(z.string(), z.unknown()).optional().default({}),
  providerMode: z.enum(["MOCK", "GEMINI"]).optional().default("MOCK"),
  credentialId: z.string().uuid().optional(),
  triggerType: z.enum(["MANUAL", "FORM"]).optional().default("MANUAL"),
  stream: z.boolean().optional().default(true),
});

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`run:${ctx.user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded for workflow runs." },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid workflow ID" }, { status: 400 });
  }

  const [wf] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, id))
    .limit(1);

  if (!wf || !canAccessWorkflow(ctx, wf, "OPERATOR")) {
    return NextResponse.json(
      { error: "Workflow not found or OPERATOR+ role required" },
      { status: wf ? 403 : 404 }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Resolve user's personal BYOK credentials if needed
  let geminiApiKey: string | undefined;
  const httpCredentials: Record<string, string> = {};

  const userCreds = await db
    .select()
    .from(userCredentials)
    .where(eq(userCredentials.userId, ctx.user.id));

  for (const cred of userCreds) {
    try {
      const plain = decryptSecret({
        encryptedKey: cred.encryptedKey,
        iv: cred.iv,
        authTag: cred.authTag,
      });
      if (cred.provider === "http_bearer" || cred.provider === "custom") {
        httpCredentials[cred.id] = plain;
      }
      if (cred.provider === "gemini") {
        if (parsed.data.credentialId && cred.id === parsed.data.credentialId) {
          geminiApiKey = plain;
        } else if (!geminiApiKey) {
          geminiApiKey = plain;
        }
      }
    } catch {
      // Skip unreadable credentials gracefully
    }
  }

  if (parsed.data.providerMode === "GEMINI" && !geminiApiKey) {
    geminiApiKey = process.env.GEMINI_API_KEY || undefined;
  }

  if (parsed.data.providerMode === "GEMINI" && !geminiApiKey) {
    return NextResponse.json(
      {
        error:
          "No Google Gemini API key found in your BYOK Vault. Add one in Vault or switch to Mock Mode.",
      },
      { status: 400 }
    );
  }

  const safeInput = redactSecrets(parsed.data.input);

  const [runRecord] = await db
    .insert(workflowRuns)
    .values({
      workflowId: wf.id,
      teamId: wf.teamId,
      triggeredBy: ctx.user.id,
      triggerType: parsed.data.triggerType,
      providerMode: parsed.data.providerMode,
      status: "RUNNING",
      inputJson: safeInput,
    })
    .returning();

  const runId = runRecord!.id;
  const graph = wf.graphJson as unknown as WorkflowGraph;

  const persistResult = async (
    result: Awaited<ReturnType<typeof executeWorkflowGraph>>
  ) => {
    if (result.traces.length > 0) {
      await db.insert(nodeExecutions).values(
        result.traces.map((t) => ({
          runId,
          nodeId: t.nodeId,
          nodeType: t.nodeType,
          nodeLabel: t.nodeLabel,
          status: t.status,
          inputJson: t.input,
          outputJson: t.output,
          errorMessage: t.errorMessage ?? null,
          durationMs: t.durationMs,
          estimatedTokens: t.estimatedTokens,
          executionOrder: t.executionOrder,
          startedAt: new Date(t.startedAt),
          finishedAt: new Date(t.finishedAt),
        }))
      );
    }

    await db
      .update(workflowRuns)
      .set({
        status: result.status,
        outputJson: result.output,
        errorMessage: result.errorMessage ?? null,
        durationMs: result.durationMs,
        totalTokens: result.totalTokens,
        finishedAt: new Date(),
      })
      .where(and(eq(workflowRuns.id, runId), eq(workflowRuns.teamId, wf.teamId)));

    await db.insert(auditLogs).values({
      teamId: ctx.team.id,
      userId: ctx.user.id,
      action: "workflow.executed",
      resourceType: "workflow_run",
      resourceId: runId,
      metadataJson: {
        workflowId: wf.id,
        status: result.status,
        providerMode: parsed.data.providerMode,
        durationMs: result.durationMs,
      },
    });
  };

  if (!parsed.data.stream) {
    const result = await executeWorkflowGraph({
      runId,
      graph,
      input: safeInput,
      providerMode: parsed.data.providerMode,
      geminiApiKey,
      httpCredentials,
    });
    await persistResult(result);
    return NextResponse.json({ runId, ...result });
  }

  // Real-time Server-Sent Events (SSE) stream
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      try {
        const result = await executeWorkflowGraph({
          runId,
          graph,
          input: safeInput,
          providerMode: parsed.data.providerMode,
          geminiApiKey,
          httpCredentials,
          onEvent: (evt) => send(evt),
        });
        await persistResult(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Execution error";
        await db
          .update(workflowRuns)
          .set({
            status: "FAILED",
            errorMessage: msg,
            finishedAt: new Date(),
          })
          .where(eq(workflowRuns.id, runId));
        send({
          type: "run:completed",
          runId,
          status: "FAILED",
          durationMs: 0,
          totalTokens: 0,
          output: {},
          errorMessage: msg,
          timestamp: new Date().toISOString(),
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
