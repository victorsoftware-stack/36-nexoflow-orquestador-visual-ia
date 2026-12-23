import dns from "dns/promises";
import net from "net";

export const HTTP_NODE_TIMEOUT_MS = 8000;
export const HTTP_NODE_MAX_RESPONSE_BYTES = 256 * 1024; // 256 KB

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    (((parts[0] ?? 0) << 24) >>> 0) +
    (((parts[1] ?? 0) << 16) >>> 0) +
    (((parts[2] ?? 0) << 8) >>> 0) +
    ((parts[3] ?? 0) >>> 0)
  );
}

function inCidrV4(ip: string, cidrBase: string, prefixBits: number): boolean {
  const ipNum = ipv4ToInt(ip);
  const baseNum = ipv4ToInt(cidrBase);
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith("::ffff:")) {
    const mappedV4 = normalized.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrBlockedIp(mappedV4);
    }
  }

  if (net.isIPv4(normalized)) {
    const blockedRanges: Array<[string, number]> = [
      ["0.0.0.0", 8], // Current network
      ["10.0.0.0", 8], // Private RFC1918
      ["100.64.0.0", 10], // Carrier-grade NAT
      ["127.0.0.0", 8], // Loopback
      ["169.254.0.0", 16], // Link-local & AWS/GCP/Azure metadata (169.254.169.254)
      ["172.16.0.0", 12], // Private RFC1918
      ["192.0.0.0", 24], // IETF protocol assignments
      ["192.168.0.0", 16], // Private RFC1918
      ["198.18.0.0", 15], // Benchmarking
      ["224.0.0.0", 4], // Multicast
      ["240.0.0.0", 4], // Reserved
    ];
    return blockedRanges.some(([base, bits]) => inCidrV4(normalized, base, bits));
  }

  if (net.isIPv6(normalized)) {
    if (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80") ||
      normalized.startsWith("ff")
    ) {
      return true;
    }
  }

  return false;
}

export interface UrlGuardResult {
  allowed: boolean;
  reason?: string;
  parsedUrl?: URL;
}

export async function validateExternalHttpUrl(
  rawUrl: string
): Promise<UrlGuardResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: "Invalid URL format." };
  }

  if (parsed.protocol !== "https:") {
    return {
      allowed: false,
      reason: "Only public HTTPS URLs are permitted (anti-SSRF policy).",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      allowed: false,
      reason: "Credentials embedded in URLs are not allowed.",
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return {
      allowed: false,
      reason: `Blocked internal hostname: ${hostname}`,
    };
  }

  // If hostname is a raw IP literal, check directly
  const strippedHost = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(strippedHost)) {
    if (isPrivateOrBlockedIp(strippedHost)) {
      return {
        allowed: false,
        reason: `Blocked private or reserved IP address: ${strippedHost}`,
      };
    }
    return { allowed: true, parsedUrl: parsed };
  }

  // Resolve DNS records and verify every resolved IP is public
  try {
    const addresses = await dns.lookup(hostname, { all: true });
    if (addresses.length === 0) {
      return { allowed: false, reason: "DNS lookup returned no addresses." };
    }
    for (const entry of addresses) {
      if (isPrivateOrBlockedIp(entry.address)) {
        return {
          allowed: false,
          reason: `DNS resolved to blocked private/internal IP (${entry.address}).`,
        };
      }
    }
  } catch {
    return {
      allowed: false,
      reason: `DNS resolution failed for host "${hostname}".`,
    };
  }

  return { allowed: true, parsedUrl: parsed };
}

export async function executeGuardedHttpRequest(options: {
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}): Promise<{
  status: number;
  ok: boolean;
  body: unknown;
  headers: Record<string, string>;
}> {
  const guard = await validateExternalHttpUrl(options.url);
  if (!guard.allowed) {
    throw new Error(`SSRF Guard Blocked Request: ${guard.reason}`);
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.min(options.timeoutMs ?? HTTP_NODE_TIMEOUT_MS, HTTP_NODE_TIMEOUT_MS)
  );

  try {
    const response = await fetch(guard.parsedUrl!.toString(), {
      method: options.method,
      headers: {
        "User-Agent": "NexoFlow-Orchestrator/1.0",
        ...(options.headers ?? {}),
      },
      body:
        options.method === "GET" || options.method === "DELETE"
          ? undefined
          : options.body,
      redirect: "error", // Prevent open-redirect SSRF bypass
      signal: controller.signal,
    });

    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > HTTP_NODE_MAX_RESPONSE_BYTES) {
            await reader.cancel();
            throw new Error(
              `HTTP response exceeded maximum size (${HTTP_NODE_MAX_RESPONSE_BYTES} bytes).`
            );
          }
          chunks.push(value);
        }
      }
    }

    const rawText = Buffer.concat(chunks).toString("utf8");
    let parsedBody: unknown = rawText;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = rawText;
      }
    }

    return {
      status: response.status,
      ok: response.ok,
      body: parsedBody,
      headers: {
        "content-type": contentType,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}
