import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, closeDbPool } from "./index";
import {
  users,
  teams,
  teamMembers,
  workflows,
  workflowVersions,
  workflowTemplates,
} from "./schema";
import { hashPassword } from "@/lib/auth";
import { SYSTEM_TEMPLATES } from "./templates";

async function seed() {
  console.log("Seeding NexoFlow database...");

  // 1. Seed system templates (idempotent)
  for (const tpl of SYSTEM_TEMPLATES) {
    const existing = await db
      .select({ id: workflowTemplates.id })
      .from(workflowTemplates)
      .where(eq(workflowTemplates.slug, tpl.slug))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(workflowTemplates).values({
        slug: tpl.slug,
        category: tpl.category,
        nameEs: tpl.nameEs,
        nameEn: tpl.nameEn,
        descriptionEs: tpl.descriptionEs,
        descriptionEn: tpl.descriptionEn,
        graphJson: tpl.graphJson,
        isSystem: true,
      });
    }
  }

  // 2. Seed demo users (all 4 RBAC roles)
  const demoPasswordHash = await hashPassword("NexoFlow2026!");
  const demoUsers: Array<{
    email: string;
    name: string;
    role: "ADMIN" | "EDITOR" | "OPERATOR" | "VIEWER";
  }> = [
    { email: "admin@nexoflow.dev", name: "Admin NexoFlow", role: "ADMIN" },
    { email: "editor@nexoflow.dev", name: "Elena Editora", role: "EDITOR" },
    { email: "operator@nexoflow.dev", name: "Omar Operador", role: "OPERATOR" },
    { email: "viewer@nexoflow.dev", name: "Valeria Auditora", role: "VIEWER" },
  ];

  const userIds: Record<string, string> = {};
  for (const u of demoUsers) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, u.email))
      .limit(1);

    if (existing) {
      userIds[u.email] = existing.id;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          email: u.email,
          name: u.name,
          passwordHash: demoPasswordHash,
          preferredLocale: "es",
          preferredTheme: "system",
        })
        .returning({ id: users.id });
      userIds[u.email] = inserted!.id;
    }
  }

  // 3. Seed demo team
  const adminId = userIds["admin@nexoflow.dev"]!;
  let teamId: string;
  const [existingTeam] = await db
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.slug, "nexoflow-core"))
    .limit(1);

  if (existingTeam) {
    teamId = existingTeam.id;
  } else {
    const [createdTeam] = await db
      .insert(teams)
      .values({
        name: "NexoFlow Core Team",
        slug: "nexoflow-core",
        createdBy: adminId,
      })
      .returning({ id: teams.id });
    teamId = createdTeam!.id;
  }

  // 4. Add team memberships
  for (const u of demoUsers) {
    const uid = userIds[u.email]!;
    await db
      .insert(teamMembers)
      .values({
        teamId,
        userId: uid,
        role: u.role,
      })
      .onConflictDoNothing();
  }

  // 5. Seed 2 starter workflows in the demo team if none exist
  const existingWorkflows = await db
    .select({ id: workflows.id })
    .from(workflows)
    .where(eq(workflows.teamId, teamId))
    .limit(1);

  if (existingWorkflows.length === 0) {
    for (const tpl of SYSTEM_TEMPLATES.slice(0, 2)) {
      const [wf] = await db
        .insert(workflows)
        .values({
          teamId,
          ownerId: adminId,
          name: tpl.nameEs,
          description: tpl.descriptionEs,
          visibility: "TEAM",
          status: "PUBLISHED",
          currentVersion: 1,
          graphJson: tpl.graphJson,
        })
        .returning({ id: workflows.id });

      await db.insert(workflowVersions).values({
        workflowId: wf!.id,
        versionNumber: 1,
        graphJson: tpl.graphJson,
        changeNote: "Versión inicial (seed)",
        createdBy: adminId,
      });
    }
  }

  console.log("NexoFlow seed complete.");
  console.log("Demo accounts (password: NexoFlow2026!):");
  console.log("  - admin@nexoflow.dev (ADMIN)");
  console.log("  - editor@nexoflow.dev (EDITOR)");
  console.log("  - operator@nexoflow.dev (OPERATOR)");
  console.log("  - viewer@nexoflow.dev (VIEWER)");
}

seed()
  .then(() => closeDbPool())
  .catch(async (err) => {
    console.error("Seed failed:", err);
    await closeDbPool();
    process.exit(1);
  });
