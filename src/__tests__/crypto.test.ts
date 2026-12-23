import { describe, it, expect } from "vitest";
import {
  encryptSecret,
  decryptSecret,
  redactSecrets,
  generateWebhookToken,
  hashToken,
} from "@/lib/crypto";

describe("BYOK AES-256-GCM Encryption & Secret Redaction", () => {
  it("encrypts and decrypts API keys accurately with unique IVs", () => {
    const apiKey = "AIzaSyDemoSecretKeyForTesting123456789";
    const enc1 = encryptSecret(apiKey);
    const enc2 = encryptSecret(apiKey);

    expect(enc1.encryptedKey).not.toBe(apiKey);
    expect(enc1.iv).not.toBe(enc2.iv);
    expect(enc1.keyHint).toBe("••••6789");

    const plain1 = decryptSecret(enc1);
    const plain2 = decryptSecret(enc2);
    expect(plain1).toBe(apiKey);
    expect(plain2).toBe(apiKey);
  });

  it("rejects tampered ciphertext or authTag", () => {
    const enc = encryptSecret("AIzaSySuperSecretKey9999");
    const tampered = {
      ...enc,
      encryptedKey: Buffer.from("tampered-data").toString("base64"),
    };
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it("redacts API keys, bearer tokens, and sensitive fields from traces", () => {
    const secret = "AIzaSySecretLeakTest1234567890abcdef";
    const trace = {
      headers: { Authorization: "Bearer super-secret-token-123" },
      apiKey: "my-private-key",
      prompt: `Call Gemini with ${secret}`,
    };
    const cleaned = redactSecrets(trace, [secret]);
    expect(cleaned.headers.Authorization).toBe("[REDACTED]");
    expect(cleaned.apiKey).toBe("[REDACTED]");
    expect(cleaned.prompt).not.toContain(secret);
    expect(cleaned.prompt).toContain("[REDACTED]");
  });

  it("hashes webhook tokens deterministically with SHA-256", () => {
    const { raw, hash } = generateWebhookToken();
    expect(raw.startsWith("nxf_wh_")).toBe(true);
    expect(hash).toBe(hashToken(raw));
    expect(hash).not.toBe(raw);
  });
});
