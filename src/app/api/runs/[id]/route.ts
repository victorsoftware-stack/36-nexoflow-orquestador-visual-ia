import { NextResponse } from "next/server";
import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { workflowRuns, workflows, nodeExecutions } from "@/db/schema";
import { getAuthContext, canAccessWorkflow } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid run ID" }, { status: 400 });
  }

  const [run] = await db
    .select()
    .from(workflowRuns)
    .where(eq(workflowRuns.id, id))
    .limit(1);

  if (!run) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }

  const [wf] = await db
    .select()
    .from(workflows)
    .where(eq(workflows.id, run.workflowId))
    .limit(1);

  if (!wf || !canAccessWorkflow(ctx, wf, "VIEWER")) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }

  const traces = await db
    .select()
    .from(nodeExecutions)
    .where(eq(nodeExecutions.runId, run.id))
    .orderBy(asc(nodeExecutions.executionOrder));

  return NextResponse.json({
    run,
    workflowName: wf.name,
    traces,
  });
}
