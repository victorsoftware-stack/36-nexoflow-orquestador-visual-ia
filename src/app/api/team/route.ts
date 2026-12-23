import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, users, auditLogs } from "@/db/schema";
import { getAuthContext, hasRole, checkCsrfOrigin } from "@/lib/auth";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const members = await db
    .select({
      memberId: teamMembers.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      role: teamMembers.role,
      joinedAt: teamMembers.createdAt,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(eq(teamMembers.teamId, ctx.team.id));

  return NextResponse.json({
    team: ctx.team,
    members,
  });
}

const addMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["ADMIN", "EDITOR", "OPERATOR", "VIEWER"]),
});

export async function POST(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasRole(ctx.team.role, "ADMIN")) {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required" },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid member input" }, { status: 400 });
  }

  const [targetUser] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.email, parsed.data.email.toLowerCase().trim()))
    .limit(1);

  if (!targetUser) {
    return NextResponse.json(
      { error: "User not found. They must register an account first." },
      { status: 404 }
    );
  }

  await db
    .insert(teamMembers)
    .values({
      teamId: ctx.team.id,
      userId: targetUser.id,
      role: parsed.data.role,
    })
    .onConflictDoUpdate({
      target: [teamMembers.teamId, teamMembers.userId],
      set: { role: parsed.data.role },
    });

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "team.member_added",
    resourceType: "team_member",
    resourceId: targetUser.id,
    metadataJson: { email: targetUser.email, role: parsed.data.role },
  });

  return NextResponse.json({ ok: true, member: { ...targetUser, role: parsed.data.role } });
}

const updateRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["ADMIN", "EDITOR", "OPERATOR", "VIEWER"]),
});

export async function PATCH(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasRole(ctx.team.role, "ADMIN")) {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required" },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role payload" }, { status: 400 });
  }

  await db
    .update(teamMembers)
    .set({ role: parsed.data.role })
    .where(
      and(
        eq(teamMembers.teamId, ctx.team.id),
        eq(teamMembers.userId, parsed.data.userId)
      )
    );

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "team.role_updated",
    resourceType: "team_member",
    resourceId: parsed.data.userId,
    metadataJson: { role: parsed.data.role },
  });

  return NextResponse.json({ ok: true });
}
