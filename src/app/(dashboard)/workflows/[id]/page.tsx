import { notFound, redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { workflows, workflowVersions } from "@/db/schema";
import { getAuthContext, canAccessWorkflow } from "@/lib/auth";
import { WorkflowStudio } from "@/components/canvas/WorkflowStudio";

export default async function WorkflowStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const [wf] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, id))
    .limit(1);

  if (!wf || !canAccessWorkflow(ctx, wf, "VIEWER")) {
    notFound();
  }

  const versions = await db
    .select()
    .from(workflowVersions)
    .where(eq(workflowVersions.workflowId, wf.id))
    .orderBy(desc(workflowVersions.versionNumber))
    .limit(15);

  return (
    <WorkflowStudio
      workflow={{
        id: wf.id,
        name: wf.name,
        description: wf.description,
        visibility: wf.visibility,
        status: wf.status,
        currentVersion: wf.currentVersion,
        graphJson: wf.graphJson,
      }}
      versions={versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        changeNote: v.changeNote,
        graphJson: v.graphJson,
        createdAt: v.createdAt.toISOString(),
      }))}
      role={ctx.team.role}
    />
  );
}
