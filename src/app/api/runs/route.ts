import { NextResponse } from "next/server";
import { and, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { workflowRuns, workflows } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const workflowId = searchParams.get("workflowId");

  const rows = await db
    .select({
      id: workflowRuns.id,
      workflowId: workflowRuns.workflowId,
      workflowName: workflows.name,
      triggerType: workflowRuns.triggerType,
      providerMode: workflowRuns.providerMode,
      status: workflowRuns.status,
      durationMs: workflowRuns.durationMs,
      totalTokens: workflowRuns.totalTokens,
      errorMessage: workflowRuns.errorMessage,
      startedAt: workflowRuns.startedAt,
      finishedAt: workflowRuns.finishedAt,
    })
    .from(workflowRuns)
    .innerJoin(workflows, eq(workflowRuns.workflowId, workflows.id))
    .where(
      and(
        eq(workflowRuns.teamId, ctx.team.id),
        or(
          eq(workflows.visibility, "TEAM"),
          eq(workflows.ownerId, ctx.user.id)
        ),
        workflowId ? eq(workflowRuns.workflowId, workflowId) : undefined
      )
    )
    .orderBy(desc(workflowRuns.startedAt))
    .limit(50);

  return NextResponse.json({ runs: rows });
}
