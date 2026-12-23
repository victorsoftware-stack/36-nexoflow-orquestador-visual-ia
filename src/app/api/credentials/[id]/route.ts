import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userCredentials, auditLogs } from "@/db/schema";
import { getAuthContext, checkCsrfOrigin } from "@/lib/auth";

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
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid credential ID" }, { status: 400 });
  }

  const deleted = await db
    .delete(userCredentials)
    .where(
      and(eq(userCredentials.id, id), eq(userCredentials.userId, ctx.user.id))
    )
    .returning({ id: userCredentials.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  }

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "credential.deleted",
    resourceType: "user_credential",
    resourceId: id,
  });

  return NextResponse.json({ ok: true });
}
