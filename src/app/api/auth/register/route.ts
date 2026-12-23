import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, teams, teamMembers, auditLogs } from "@/db/schema";
import { hashPassword, setSessionCookie, checkCsrfOrigin } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().min(2).max(120),
  teamName: z.string().min(2).max(120).optional(),
});

export async function POST(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Try again later." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase().trim();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const [createdUser] = await db
    .insert(users)
    .values({
      email,
      name: parsed.data.name.trim(),
      passwordHash,
      preferredLocale: "es",
      preferredTheme: "system",
    })
    .returning({ id: users.id, email: users.email, name: users.name });

  const teamLabel =
    parsed.data.teamName?.trim() || `${parsed.data.name.trim()}'s Team`;
  const slugBase = teamLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const slug = `${slugBase || "team"}-${Date.now().toString(36)}`;

  const [createdTeam] = await db
    .insert(teams)
    .values({
      name: teamLabel,
      slug,
      createdBy: createdUser!.id,
    })
    .returning({ id: teams.id, name: teams.name, slug: teams.slug });

  await db.insert(teamMembers).values({
    teamId: createdTeam!.id,
    userId: createdUser!.id,
    role: "ADMIN",
  });

  await db.insert(auditLogs).values({
    teamId: createdTeam!.id,
    userId: createdUser!.id,
    action: "user.registered",
    resourceType: "user",
    resourceId: createdUser!.id,
    metadataJson: { teamSlug: createdTeam!.slug },
  });

  await setSessionCookie({
    userId: createdUser!.id,
    email: createdUser!.email,
    name: createdUser!.name,
  });

  return NextResponse.json(
    {
      user: createdUser,
      team: { ...createdTeam, role: "ADMIN" },
    },
    { status: 201 }
  );
}
