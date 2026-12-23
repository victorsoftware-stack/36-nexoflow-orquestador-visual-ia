import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { users, teamMembers, teams, type TeamRole } from "@/db/schema";

export const SESSION_COOKIE_NAME = "nexoflow_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be configured in production");
    }
    return new TextEncoder().encode("nexoflow-dev-auth-secret-change-in-prod");
  }
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
}

export async function signSessionToken(
  payload: SessionPayload
): Promise<string> {
  return new SignJWT({
    sub: payload.userId,
    email: payload.email,
    name: payload.name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getAuthSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export interface AuthContext {
  user: {
    id: string;
    email: string;
    name: string;
    preferredLocale: string;
    preferredTheme: string;
  };
  team: {
    id: string;
    name: string;
    slug: string;
    role: TeamRole;
  };
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function getAuthContext(
  teamId?: string
): Promise<AuthContext | null> {
  const session = await getCurrentSession();
  if (!session) return null;

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      preferredLocale: users.preferredLocale,
      preferredTheme: users.preferredTheme,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!user) return null;

  const memberships = await db
    .select({
      teamId: teams.id,
      teamName: teams.name,
      teamSlug: teams.slug,
      role: teamMembers.role,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teamMembers.teamId, teams.id))
    .where(
      teamId
        ? and(eq(teamMembers.userId, user.id), eq(teamMembers.teamId, teamId))
        : eq(teamMembers.userId, user.id)
    )
    .limit(1);

  const active = memberships[0];
  if (!active) return null;

  return {
    user,
    team: {
      id: active.teamId,
      name: active.teamName,
      slug: active.teamSlug,
      role: active.role,
    },
  };
}

const ROLE_WEIGHT: Record<TeamRole, number> = {
  VIEWER: 1,
  OPERATOR: 2,
  EDITOR: 3,
  ADMIN: 4,
};

export function hasRole(userRole: TeamRole, requiredRole: TeamRole): boolean {
  return ROLE_WEIGHT[userRole] >= ROLE_WEIGHT[requiredRole];
}

export function canAccessWorkflow(
  ctx: AuthContext,
  workflow: { teamId: string; ownerId: string; visibility: "PRIVATE" | "TEAM" },
  requiredRole: TeamRole = "VIEWER"
): boolean {
  if (workflow.teamId !== ctx.team.id) return false;
  if (workflow.visibility === "PRIVATE" && workflow.ownerId !== ctx.user.id) {
    return false;
  }
  return hasRole(ctx.team.role, requiredRole);
}

export function checkCsrfOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser API/test client
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}
