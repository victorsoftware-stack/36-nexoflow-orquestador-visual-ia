import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workflows, workflowWebhooks, auditLogs } from "@/db/schema";
import {
  getAuthContext,
  canAccessWorkflow,
  checkCsrfOrigin,
} from "@/lib/auth";
import { generateWebhookToken } from "@/lib/crypto";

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

  if (!wf || !canAccessWorkflow(ctx, wf, "EDITOR")) {
    return NextResponse.json(
      { error: "Workflow not found or EDITOR+ role required" },
      { status: wf ? 403 : 404 }
    );
  }

  // Replace existing webhook token for this workflow
  await db
    .delete(workflowWebhooks)
    .where(eq(workflowWebhooks.workflowId, wf.id));

  const { raw, hash } = generateWebhookToken();
  const [created] = await db
    .insert(workflowWebhooks)
    .values({
      workflowId: wf.id,
      tokenHash: hash,
      isActive: true,
    })
    .returning({
      id: workflowWebhooks.id,
      isActive: workflowWebhooks.isActive,
      createdAt: workflowWebhooks.createdAt,
    });

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "webhook.rotated",
    resourceType: "workflow",
    resourceId: wf.id,
  });

  return NextResponse.json(
    {
      webhook: created,
      token: raw,
      endpoint: `/api/webhooks/${raw}`,
    },
    { status: 201 }
  );
}
