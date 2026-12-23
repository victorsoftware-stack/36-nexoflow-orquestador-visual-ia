import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { workflows, workflowVersions, auditLogs } from "@/db/schema";
import { getAuthContext, hasRole, checkCsrfOrigin } from "@/lib/auth";
import { validateWorkflowGraph } from "@/engine/validator";

const createWorkflowSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(1000).optional().default(""),
  visibility: z.enum(["PRIVATE", "TEAM"]).optional().default("TEAM"),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional().default("DRAFT"),
  graphJson: z.unknown(),
});

const DEFAULT_STARTER_GRAPH = {
  nodes: [
    {
      id: "trigger_1",
      type: "trigger_manual",
      position: { x: 80, y: 180 },
      data: {
        label: "Disparador Manual",
        config: {
          sampleInput: {
            message: "Resume los beneficios de orquestar flujos de IA visualmente.",
          },
        },
      },
    },
    {
      id: "llm_1",
      type: "ai_llm_chat",
      position: { x: 400, y: 180 },
      data: {
        label: "LLM / Chat IA",
        config: {
          model: "gemini-2.0-flash",
          systemPrompt: "Eres un asistente claro y estructurado.",
          userPrompt: "{{trigger_1.output}}",
          temperature: 0.4,
          maxTokens: 400,
        },
      },
    },
    {
      id: "output_1",
      type: "action_markdown_output",
      position: { x: 740, y: 180 },
      data: {
        label: "Salida Markdown",
        config: {
          title: "Resultado del Flujo",
          template: "{{llm_1.output}}",
        },
      },
    },
  ],
  edges: [
    { id: "e1", source: "trigger_1", target: "llm_1", sourceHandle: "default" },
    { id: "e2", source: "llm_1", target: "output_1", sourceHandle: "default" },
  ],
};

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const list = await db
    .select()
    .from(workflows)
    .where(
      and(
        eq(workflows.teamId, ctx.team.id),
        or(
          eq(workflows.visibility, "TEAM"),
          eq(workflows.ownerId, ctx.user.id)
        )
      )
    )
    .orderBy(desc(workflows.updatedAt));

  return NextResponse.json({ workflows: list, role: ctx.team.role });
}

export async function POST(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasRole(ctx.team.role, "EDITOR")) {
    return NextResponse.json(
      { error: "Forbidden: EDITOR or ADMIN role required" },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawBody = (body ?? {}) as Record<string, unknown>;
  const parsed = createWorkflowSchema.safeParse({
    ...rawBody,
    graphJson: rawBody.graphJson ?? DEFAULT_STARTER_GRAPH,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const validation = validateWorkflowGraph(parsed.data.graphJson);
  if (!validation.valid) {
    return NextResponse.json(
      { error: "Invalid workflow DAG", details: validation.errors },
      { status: 400 }
    );
  }

  const graphJson = parsed.data.graphJson as typeof DEFAULT_STARTER_GRAPH;

  const [created] = await db
    .insert(workflows)
    .values({
      teamId: ctx.team.id,
      ownerId: ctx.user.id,
      name: parsed.data.name.trim(),
      description: parsed.data.description.trim(),
      visibility: parsed.data.visibility,
      status: parsed.data.status,
      currentVersion: 1,
      graphJson,
    })
    .returning();

  await db.insert(workflowVersions).values({
    workflowId: created!.id,
    versionNumber: 1,
    graphJson,
    changeNote: "Initial version",
    createdBy: ctx.user.id,
  });

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "workflow.created",
    resourceType: "workflow",
    resourceId: created!.id,
    metadataJson: { name: created!.name, visibility: created!.visibility },
  });

  return NextResponse.json({ workflow: created }, { status: 201 });
}
