import { NextResponse } from "next/server";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { userCredentials, auditLogs } from "@/db/schema";
import { getAuthContext, checkCsrfOrigin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";

const createCredentialSchema = z.object({
  provider: z.enum(["gemini", "http_bearer", "custom"]),
  label: z.string().min(2).max(120),
  secret: z.string().min(6).max(512),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Strictly personal BYOK vault — NEVER return encryptedKey, iv, or authTag
  const list = await db
    .select({
      id: userCredentials.id,
      provider: userCredentials.provider,
      label: userCredentials.label,
      keyHint: userCredentials.keyHint,
      createdAt: userCredentials.createdAt,
      updatedAt: userCredentials.updatedAt,
    })
    .from(userCredentials)
    .where(eq(userCredentials.userId, ctx.user.id))
    .orderBy(desc(userCredentials.createdAt));

  return NextResponse.json({ credentials: list });
}

export async function POST(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createCredentialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const encrypted = encryptSecret(parsed.data.secret.trim());

  const [created] = await db
    .insert(userCredentials)
    .values({
      userId: ctx.user.id,
      provider: parsed.data.provider,
      label: parsed.data.label.trim(),
      encryptedKey: encrypted.encryptedKey,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyHint: encrypted.keyHint,
    })
    .returning({
      id: userCredentials.id,
      provider: userCredentials.provider,
      label: userCredentials.label,
      keyHint: userCredentials.keyHint,
      createdAt: userCredentials.createdAt,
    });

  await db.insert(auditLogs).values({
    teamId: ctx.team.id,
    userId: ctx.user.id,
    action: "credential.created",
    resourceType: "user_credential",
    resourceId: created!.id,
    metadataJson: { provider: created!.provider, label: created!.label },
  });

  return NextResponse.json({ credential: created }, { status: 201 });
}
