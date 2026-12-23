import { describe, it, expect } from "vitest";
import {
  isPrivateOrBlockedIp,
  validateExternalHttpUrl,
} from "@/engine/http-guard";

describe("HTTP Node Anti-SSRF Guard", () => {
  it("identifies private, loopback, link-local, and metadata IPs", () => {
    expect(isPrivateOrBlockedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrBlockedIp("10.0.0.1")).toBe(true);
    expect(isPrivateOrBlockedIp("172.16.5.10")).toBe(true);
    expect(isPrivateOrBlockedIp("192.168.1.100")).toBe(true);
    expect(isPrivateOrBlockedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrBlockedIp("::1")).toBe(true);
    expect(isPrivateOrBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrBlockedIp("fe80::1")).toBe(true);
    expect(isPrivateOrBlockedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrBlockedIp("1.1.1.1")).toBe(false);
  });

  it("blocks non-HTTPS URLs, localhost, metadata, and private IPs", async () => {
    const blockedUrls = [
      "http://example.com/api",
      "https://localhost/admin",
      "https://127.0.0.1/secret",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.8/internal",
      "https://192.168.0.1/router",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://user:pass@example.com/resource",
    ];

    for (const url of blockedUrls) {
      const res = await validateExternalHttpUrl(url);
      expect(res.allowed, `Expected ${url} to be blocked`).toBe(false);
    }
  });
});
