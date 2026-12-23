import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  workflowTemplates,
  workflows,
  workflowVersions,
  auditLogs,
} from "@/db/schema";
import { getAuthContext, hasRole, checkCsrfOrigin } from "@/lib/auth";
import { SYSTEM_TEMPLATES } from "@/db/templates";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let list = await db.select().from(workflowTemplates);

  // Auto-seed system templates if DB table is empty
  if (list.length === 0) {
    for (const tpl of SYSTEM_TEMPLATES) {
      await db
        .insert(workflowTemplates)
        .values({
          slug: tpl.slug,
          category: tpl.category,
          nameEs: tpl.nameEs,
          nameEn: tpl.nameEn,
          descriptionEs: tpl.descriptionEs,
          descriptionEn: tpl.descriptionEn,
          graphJson: tpl.graphJson,
          isSystem: true,
        })
        .onConflictDoNothing();
    }
    list = await db.select().from(workflowTemplates);
  }

  return NextResponse.json({ templates: list, role: ctx.team.role });
}

const cloneSchema = z.object({
  slug: z.string().min(1).max(120),
  locale: z.enum(["es", "en"]).optional().default("es"),
});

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

  const parsed = cloneSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid template slug" }, { status: 400 });
  }

  const [tpl] = await db
    .select()
    .from(workflowTemplates)
    .where(eq(workflowTemplates.slug, parsed.data.slug))
    .limit(1);

  const fallback = SYSTEM_TEMPLATES.find((t) => t.slug === parsed.data.slug);
  const source = tpl ?? fallback;

  if (!source) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const name = parsed.data.locale === "en" ? source.nameEn : source.nameEs;
  const description =
    parsed.data.locale === "en" ? source.descriptionEn : source.descriptionEs;

  const [created] = await db
    .insert(workflows)
    .values({
      teamId: ctx.team.id,
      ownerId: ctx.user.id,
      name,
      description,
      visibility: "TEAM",
      status: "DRAFT",
      currentVersion: 1,
      graphJson: source.graphJson,
    })
    .returning();

  await db.insert(workflowVersions).values({
    workflowId: created!.id,
    versionNumber: 1,
    graphJson: source.graphJson,
    changeNote: `Cloned from template: ${source.slug}`,
    createdBy: ctx.user.id,
  });

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "workflow.cloned_template",
    resourceType: "workflow",
    resourceId: created!.id,
    metadataJson: { templateSlug: source.slug },
  });

  return NextResponse.json({ workflow: created }, { status: 201 });
}
