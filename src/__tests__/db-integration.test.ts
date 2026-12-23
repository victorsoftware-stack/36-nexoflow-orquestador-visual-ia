import "@/db/env";
import { describe, it, expect, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { db, closeDbPool } from "@/db";
import {
  users,
  teams,
  teamMembers,
  workflows,
  userCredentials,
  workflowRuns,
  nodeExecutions,
} from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { executeWorkflowGraph } from "@/engine/executor";
import { SYSTEM_TEMPLATES } from "@/db/templates";
import type { WorkflowGraph } from "@/engine/types";

const shouldRunDbTests = Boolean(process.env.RUN_DB_TESTS === "true");

describe.skipIf(!shouldRunDbTests)(
  "PostgreSQL Persistence Integration Tests",
  () => {
    afterAll(async () => {
      await closeDbPool();
    });

    it("persists user, team, encrypted BYOK credential, workflow, run, and node executions", async () => {
      const email = `integration-${Date.now()}@nexoflow.test`;
      const passwordHash = await hashPassword("StrongPass123!");

      const [user] = await db
        .insert(users)
        .values({ email, name: "Integration Tester", passwordHash })
        .returning();

      const [team] = await db
        .insert(teams)
        .values({
          name: "Integration Team",
          slug: `int-team-${Date.now()}`,
          createdBy: user!.id,
        })
        .returning();

      await db.insert(teamMembers).values({
        teamId: team!.id,
        userId: user!.id,
        role: "ADMIN",
      });

      // Store encrypted BYOK credential
      const rawKey = "AIzaSyIntegrationTestKey987654321";
      const enc = encryptSecret(rawKey);
      const [cred] = await db
        .insert(userCredentials)
        .values({
          userId: user!.id,
          provider: "gemini",
          label: "Test Gemini Key",
          encryptedKey: enc.encryptedKey,
          iv: enc.iv,
          authTag: enc.authTag,
          keyHint: enc.keyHint,
        })
        .returning();

      expect(cred!.encryptedKey).not.toBe(rawKey);
      expect(
        decryptSecret({
          encryptedKey: cred!.encryptedKey,
          iv: cred!.iv,
          authTag: cred!.authTag,
        })
      ).toBe(rawKey);

      // Persist workflow from template & run in Mock mode
      const tpl = SYSTEM_TEMPLATES[0]!;
      const [wf] = await db
        .insert(workflows)
        .values({
          teamId: team!.id,
          ownerId: user!.id,
          name: tpl.nameEn,
          description: tpl.descriptionEn,
          visibility: "TEAM",
          status: "PUBLISHED",
          currentVersion: 1,
          graphJson: tpl.graphJson,
        })
        .returning();

      const [run] = await db
        .insert(workflowRuns)
        .values({
          workflowId: wf!.id,
          teamId: team!.id,
          triggeredBy: user!.id,
          triggerType: "MANUAL",
          providerMode: "MOCK",
          status: "RUNNING",
          inputJson: { message: "Urgent billing error" },
        })
        .returning();

      const execResult = await executeWorkflowGraph({
        runId: run!.id,
        graph: tpl.graphJson as unknown as WorkflowGraph,
        input: { message: "Urgent billing error" },
        providerMode: "MOCK",
      });

      await db.insert(nodeExecutions).values(
        execResult.traces.map((t) => ({
          runId: run!.id,
          nodeId: t.nodeId,
          nodeType: t.nodeType,
          nodeLabel: t.nodeLabel,
          status: t.status,
          inputJson: t.input,
          outputJson: t.output,
          durationMs: t.durationMs,
          estimatedTokens: t.estimatedTokens,
          executionOrder: t.executionOrder,
          startedAt: new Date(t.startedAt),
          finishedAt: new Date(t.finishedAt),
        }))
      );

      await db
        .update(workflowRuns)
        .set({
          status: execResult.status,
          durationMs: execResult.durationMs,
          totalTokens: execResult.totalTokens,
          finishedAt: new Date(),
        })
        .where(eq(workflowRuns.id, run!.id));

      const savedTraces = await db
        .select()
        .from(nodeExecutions)
        .where(eq(nodeExecutions.runId, run!.id));

      expect(savedTraces.length).toBe(tpl.graphJson.nodes.length);

      // Cleanup test records
      await db.delete(users).where(eq(users.id, user!.id));
    });
  }
);
