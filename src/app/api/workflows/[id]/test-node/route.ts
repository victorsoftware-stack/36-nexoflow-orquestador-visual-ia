import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workflows, userCredentials } from "@/db/schema";
import {
  getAuthContext,
  canAccessWorkflow,
  checkCsrfOrigin,
} from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { executeSingleNodeTest } from "@/engine/executor";
import { workflowNodeSchema } from "@/engine/validator";
import type { WorkflowNode } from "@/engine/types";

const testNodeSchema = z.object({
  node: workflowNodeSchema,
  mockScope: z.record(z.string(), z.unknown()).optional().default({
    input: { message: "Texto de prueba para el nodo." },
  }),
  providerMode: z.enum(["MOCK", "GEMINI"]).optional().default("MOCK"),
});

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

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid workflow ID" }, { status: 400 });
  }

  const [wf] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, id))
    .limit(1);

  if (!wf || !canAccessWorkflow(ctx, wf, "OPERATOR")) {
    return NextResponse.json(
      { error: "Workflow not found or insufficient permissions" },
      { status: wf ? 403 : 404 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = testNodeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid node test payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let geminiApiKey: string | undefined;
  if (parsed.data.providerMode === "GEMINI") {
    const creds = await db
      .select()
      .from(userCredentials)
      .where(eq(userCredentials.userId, ctx.user.id));
    const geminiCred = creds.find((c) => c.provider === "gemini");
    if (geminiCred) {
      geminiApiKey = decryptSecret({
        encryptedKey: geminiCred.encryptedKey,
        iv: geminiCred.iv,
        authTag: geminiCred.authTag,
      });
    } else {
      geminiApiKey = process.env.GEMINI_API_KEY || undefined;
    }
  }

  const trace = await executeSingleNodeTest({
    node: parsed.data.node as WorkflowNode,
    mockScope: parsed.data.mockScope,
    providerMode: parsed.data.providerMode,
    geminiApiKey,
  });

  return NextResponse.json({ trace });
}
