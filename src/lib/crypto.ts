import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function getMasterKey(): Buffer {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "CREDENTIALS_ENCRYPTION_KEY must be set in production environment"
      );
    }
    // Deterministic dev/test fallback key (32 bytes)
    return crypto
      .createHash("sha256")
      .update("nexoflow-dev-fallback-encryption-key")
      .digest();
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const buf = Buffer.from(raw, "utf8");
  if (buf.length === 32) {
    return buf;
  }
  return crypto.createHash("sha256").update(raw).digest();
}

export interface EncryptedPayload {
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyHint: string;
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  if (!plaintext || plaintext.trim().length < 4) {
    throw new Error("Secret value is too short");
  }
  const key = getMasterKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  const clean = plaintext.trim();
  const keyHint = `••••${clean.slice(-4)}`;

  return {
    encryptedKey: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyHint,
  };
}

export function decryptSecret(payload: {
  encryptedKey: string;
  iv: string;
  authTag: string;
}): string {
  const key = getMasterKey();
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const encrypted = Buffer.from(payload.encryptedKey, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateWebhookToken(): { raw: string; hash: string } {
  const raw = `nxf_wh_${crypto.randomBytes(24).toString("hex")}`;
  return { raw, hash: hashToken(raw) };
}

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|secret|token|authorization|password|bearer|credential)/i;

const SECRET_VALUE_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{30,}/g,
  /sk-[0-9A-Za-z\-_]{20,}/g,
  /Bearer\s+[0-9A-Za-z\-._~+/]+=*/gi,
  /nxf_wh_[0-9a-f]{24,}/gi,
];

export function redactString(input: string, extraSecrets: string[] = []): string {
  let out = input;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  for (const secret of extraSecrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  return out;
}

export function redactSecrets<T>(value: T, extraSecrets: string[] = []): T {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return redactString(value, extraSecrets) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      redactSecrets(item, extraSecrets)
    ) as unknown as T;
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k) && typeof v === "string") {
        result[k] = "[REDACTED]";
      } else {
        result[k] = redactSecrets(v, extraSecrets);
      }
    }
    return result as T;
  }
  return value;
}
