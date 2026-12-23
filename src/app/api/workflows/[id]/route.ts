import { NextResponse } from "next/server";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  workflows,
  workflowVersions,
  workflowWebhooks,
  auditLogs,
  type StoredWorkflowGraph,
} from "@/db/schema";
import {
  getAuthContext,
  canAccessWorkflow,
  checkCsrfOrigin,
} from "@/lib/auth";
import { validateWorkflowGraph } from "@/engine/validator";

const updateWorkflowSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(1000).optional(),
  visibility: z.enum(["PRIVATE", "TEAM"]).optional(),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
  graphJson: z.unknown().optional(),
  changeNote: z.string().max(280).optional(),
});

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  if (!wf || !canAccessWorkflow(ctx, wf, "VIEWER")) {
    return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  }

  const versions = await db
    .select({
      id: workflowVersions.id,
      versionNumber: workflowVersions.versionNumber,
      changeNote: workflowVersions.changeNote,
      graphJson: workflowVersions.graphJson,
      createdAt: workflowVersions.createdAt,
    })
    .from(workflowVersions)
    .where(eq(workflowVersions.workflowId, wf.id))
    .orderBy(desc(workflowVersions.versionNumber))
    .limit(20);

  const [webhook] = await db
    .select({
      id: workflowWebhooks.id,
      isActive: workflowWebhooks.isActive,
      lastTriggeredAt: workflowWebhooks.lastTriggeredAt,
      createdAt: workflowWebhooks.createdAt,
    })
    .from(workflowWebhooks)
    .where(eq(workflowWebhooks.workflowId, wf.id))
    .limit(1);

  return NextResponse.json({
    workflow: wf,
    versions,
    webhook: webhook ?? null,
    role: ctx.team.role,
  });
}

export async function PUT(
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
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid workflow ID" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, id))
    .limit(1);

  if (!existing || !canAccessWorkflow(ctx, existing, "EDITOR")) {
    return NextResponse.json(
      { error: "Workflow not found or insufficient permissions" },
      { status: existing ? 403 : 404 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateWorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let nextGraph = existing.graphJson;
  let nextVersion = existing.currentVersion;

  if (parsed.data.graphJson !== undefined) {
    const validation = validateWorkflowGraph(parsed.data.graphJson);
    if (!validation.valid) {
      return NextResponse.json(
        { error: "Invalid workflow DAG", details: validation.errors },
        { status: 400 }
      );
    }
    nextGraph = parsed.data.graphJson as StoredWorkflowGraph;
    nextVersion = existing.currentVersion + 1;
  }

  const [updated] = await db
    .update(workflows)
    .set({
      name: parsed.data.name?.trim() ?? existing.name,
      description: parsed.data.description?.trim() ?? existing.description,
      visibility: parsed.data.visibility ?? existing.visibility,
      status: parsed.data.status ?? existing.status,
      currentVersion: nextVersion,
      graphJson: nextGraph,
      updatedAt: new Date(),
    })
    .where(eq(workflows.id, existing.id))
    .returning();

  if (parsed.data.graphJson !== undefined) {
    await db.insert(workflowVersions).values({
      workflowId: existing.id,
      versionNumber: nextVersion,
      graphJson: nextGraph,
      changeNote: parsed.data.changeNote?.trim() || `Version ${nextVersion}`,
      createdBy: ctx.user.id,
    });
  }

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "workflow.updated",
    resourceType: "workflow",
    resourceId: existing.id,
    metadataJson: { version: nextVersion },
  });

  return NextResponse.json({ workflow: updated });
}

export async function DELETE(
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
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid workflow ID" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, id))
    .limit(1);

  if (!existing || !canAccessWorkflow(ctx, existing, "EDITOR")) {
    return NextResponse.json(
      { error: "Workflow not found or insufficient permissions" },
      { status: existing ? 403 : 404 }
    );
  }

  if (existing.ownerId !== ctx.user.id && ctx.team.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only the workflow owner or team ADMIN can delete it." },
      { status: 403 }
    );
  }

  await db.delete(workflows).where(eq(workflows.id, existing.id));

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "workflow.deleted",
    resourceType: "workflow",
    resourceId: existing.id,
    metadataJson: { name: existing.name },
  });

  return NextResponse.json({ ok: true });
}
