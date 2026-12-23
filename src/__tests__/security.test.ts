import { describe, it, expect } from "vitest";
import { evaluateCondition, applySafeTransform } from "@/engine/evaluator";
import { sanitizeMarkdownOutput } from "@/lib/sanitize";
import { canAccessWorkflow, hasRole, type AuthContext } from "@/lib/auth";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit";

describe("OWASP Security Controls (Anti-RCE, Anti-XSS, RBAC/IDOR, Rate Limit)", () => {
  it("evaluates conditions declaratively without executing JS expressions (Anti-RCE)", () => {
    expect(
      evaluateCondition({
        leftValue: "process.exit(1)",
        operator: "contains",
        rightValue: "exit",
      })
    ).toBe(true);

    const transformed = applySafeTransform(
      "trim_and_normalize",
      "   require('child_process').execSync('whoami')   "
    );
    expect(transformed.output).toBe(
      "require('child_process').execSync('whoami')"
    );
  });

  it("sanitizes XSS payloads from AI-generated Markdown output", () => {
    const malicious =
      '## Result\n<script>alert("xss")</script><img src=x onerror="alert(1)"><a href="javascript:alert(2)">click</a>';
    const clean = sanitizeMarkdownOutput(malicious);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/onerror\s*=/i);
    expect(clean).not.toMatch(/javascript:/i);
  });

  it("enforces strict RBAC hierarchy and prevents IDOR across teams and private flows", () => {
    expect(hasRole("VIEWER", "OPERATOR")).toBe(false);
    expect(hasRole("OPERATOR", "OPERATOR")).toBe(true);
    expect(hasRole("OPERATOR", "EDITOR")).toBe(false);
    expect(hasRole("EDITOR", "EDITOR")).toBe(true);
    expect(hasRole("ADMIN", "ADMIN")).toBe(true);

    const userA: AuthContext = {
      user: {
        id: "user-a",
        email: "a@team1.dev",
        name: "User A",
        preferredLocale: "es",
        preferredTheme: "light",
      },
      team: { id: "team-1", name: "Team 1", slug: "team-1", role: "ADMIN" },
    };

    // Cross-team workflow must be denied even for ADMIN
    expect(
      canAccessWorkflow(
        userA,
        { teamId: "team-2", ownerId: "user-b", visibility: "TEAM" },
        "VIEWER"
      )
    ).toBe(false);

    // Private workflow owned by another member in the same team must be denied
    expect(
      canAccessWorkflow(
        userA,
        { teamId: "team-1", ownerId: "user-b", visibility: "PRIVATE" },
        "VIEWER"
      )
    ).toBe(false);

    // Team-shared workflow in same team is accessible
    expect(
      canAccessWorkflow(
        userA,
        { teamId: "team-1", ownerId: "user-b", visibility: "TEAM" },
        "EDITOR"
      )
    ).toBe(true);
  });

  it("enforces sliding window rate limiting", () => {
    resetRateLimitsForTest();
    expect(checkRateLimit("test-key", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("test-key", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("test-key", 2, 60_000).allowed).toBe(false);
  });
});
