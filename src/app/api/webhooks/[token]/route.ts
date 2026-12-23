import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  workflowWebhooks,
  workflows,
  workflowRuns,
  nodeExecutions,
} from "@/db/schema";
import { hashToken, redactSecrets } from "@/lib/crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { executeWorkflowGraph } from "@/engine/executor";
import type { WorkflowGraph } from "@/engine/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`webhook:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Webhook rate limit exceeded" },
      { status: 429 }
    );
  }

  const { token } = await context.params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid webhook token" }, { status: 401 });
  }

  const tokenHash = hashToken(token);
  const [hook] = await db
    .select()
    .from(workflowWebhooks)
    .where(
      and(
        eq(workflowWebhooks.tokenHash, tokenHash),
        eq(workflowWebhooks.isActive, true)
      )
    )
    .limit(1);

  if (!hook) {
    return NextResponse.json({ error: "Invalid or inactive webhook" }, { status: 401 });
  }

  const [wf] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, hook.workflowId))
    .limit(1);

  if (!wf) {
    return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  }

  let input: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      input = parsed as Record<string, unknown>;
    }
  } catch {
    input = {};
  }

  const safeInput = redactSecrets(input);
  const [runRecord] = await db
    .insert(workflowRuns)
    .values({
      workflowId: wf.id,
      teamId: wf.teamId,
      triggeredBy: null,
      triggerType: "WEBHOOK",
      providerMode: "MOCK",
      status: "RUNNING",
      inputJson: safeInput,
    })
    .returning();

  const result = await executeWorkflowGraph({
    runId: runRecord!.id,
    graph: wf.graphJson as unknown as WorkflowGraph,
    input: safeInput,
    providerMode: "MOCK",
  });

  if (result.traces.length > 0) {
    await db.insert(nodeExecutions).values(
      result.traces.map((t) => ({
        runId: runRecord!.id,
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
    .where(eq(workflowRuns.id, runRecord!.id));

  await db
    .update(workflowWebhooks)
    .set({ lastTriggeredAt: new Date() })
    .where(eq(workflowWebhooks.id, hook.id));

  return NextResponse.json({
    runId: runRecord!.id,
    status: result.status,
    durationMs: result.durationMs,
    totalTokens: result.totalTokens,
    output: result.output,
    errorMessage: result.errorMessage,
  });
}
