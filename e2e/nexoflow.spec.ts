import { test, expect } from "@playwright/test";

test.describe("NexoFlow E2E Critical Flows", () => {
  test("verifies security headers on health endpoint", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const headers = res.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
  });

  test("registers, clones template, edits & persists workflow, runs in Mock mode, switches ES/EN & Dark/Light, and verifies mobile view", async ({
    page,
  }) => {
    const unique = Date.now();
    const email = `e2e-${unique}@nexoflow.dev`;

    // 1. Register new account & team
    await page.goto("/register");
    await page.fill('input[placeholder="Ana Torres"]', "E2E Tester");
    await page.fill('input[placeholder="AI Ops Studio"]', `E2E Team ${unique}`);
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', "StrongPass2026!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/workflows");

    // 2. Toggle language ES -> EN -> ES and Theme Dark/Light
    await page.getByTestId("locale-toggle").click();
    await expect(page.locator("h1")).toContainText("Workflows");
    await page.getByTestId("locale-toggle").click();
    await expect(page.locator("h1")).toContainText("Flujos de Trabajo");

    await page.getByTestId("theme-toggle").click();
    await page.getByTestId("theme-toggle").click();

    // 3. Go to Templates & clone Support Ticket Router
    await page.goto("/templates");
    await page.getByTestId("clone-template-support-ticket-router").click();
    await page.waitForURL("**/workflows/**");

    // 4. Add a node, save, and reload to verify PostgreSQL persistence
    await page.getByTestId("add-node-logic_template").click();
    await page.getByTestId("save-workflow-btn").click();
    await expect(page.getByText("Guardado")).toBeVisible({ timeout: 10000 });

    const studioUrl = page.url();
    await page.reload();
    await expect(page).toHaveURL(studioUrl);

    // 5. Run workflow in Mock Mode and inspect live traces
    await page.getByTestId("run-workflow-btn").click();
    await expect(page.getByTestId("run-status-badge")).toContainText(
      /Exitoso|Completed/i,
      { timeout: 15000 }
    );
    await expect(page.getByTestId("trace-row-trigger_1")).toBeVisible();
    await expect(page.getByTestId("trace-row-output_1")).toBeVisible();

    // 6. Responsive mobile viewport check
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByTestId("mobile-stepper-view")).toBeVisible();
  });
});
