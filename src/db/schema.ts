import {
  pgTable,
  uuid,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  pgEnum,
} from "drizzle-orm/pg-core";

export const teamRoleEnum = pgEnum("team_role", [
  "ADMIN",
  "EDITOR",
  "OPERATOR",
  "VIEWER",
]);

export const workflowVisibilityEnum = pgEnum("workflow_visibility", [
  "PRIVATE",
  "TEAM",
]);

export const workflowStatusEnum = pgEnum("workflow_status", [
  "DRAFT",
  "PUBLISHED",
]);

export const credentialProviderEnum = pgEnum("credential_provider", [
  "gemini",
  "http_bearer",
  "custom",
]);

export const triggerTypeEnum = pgEnum("trigger_type", [
  "MANUAL",
  "FORM",
  "WEBHOOK",
]);

export const providerModeEnum = pgEnum("provider_mode", ["MOCK", "GEMINI"]);

export const runStatusEnum = pgEnum("run_status", [
  "RUNNING",
  "COMPLETED",
  "FAILED",
]);

export const nodeExecutionStatusEnum = pgEnum("node_execution_status", [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "SKIPPED",
]);

export interface StoredWorkflowGraph {
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    label?: string;
  }>;
}

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  preferredLocale: varchar("preferred_locale", { length: 8 })
    .notNull()
    .default("es"),
  preferredTheme: varchar("preferred_theme", { length: 16 })
    .notNull()
    .default("system"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const teams = pgTable("teams", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const teamMembers = pgTable(
  "team_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: teamRoleEnum("role").notNull().default("EDITOR"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("team_members_team_user_idx").on(table.teamId, table.userId),
    index("team_members_user_idx").on(table.userId),
  ]
);

export const workflows = pgTable(
  "workflows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description").notNull().default(""),
    visibility: workflowVisibilityEnum("visibility").notNull().default("TEAM"),
    status: workflowStatusEnum("status").notNull().default("DRAFT"),
    currentVersion: integer("current_version").notNull().default(1),
    graphJson: jsonb("graph_json").$type<StoredWorkflowGraph>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("workflows_team_visibility_idx").on(table.teamId, table.visibility),
    index("workflows_owner_idx").on(table.ownerId),
    index("workflows_updated_idx").on(table.updatedAt),
  ]
);

export const workflowVersions = pgTable(
  "workflow_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    graphJson: jsonb("graph_json").$type<StoredWorkflowGraph>().notNull(),
    changeNote: varchar("change_note", { length: 280 }).notNull().default(""),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("workflow_versions_wf_ver_idx").on(
      table.workflowId,
      table.versionNumber
    ),
  ]
);

export const workflowTemplates = pgTable("workflow_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  category: varchar("category", { length: 64 }).notNull(),
  nameEs: varchar("name_es", { length: 160 }).notNull(),
  nameEn: varchar("name_en", { length: 160 }).notNull(),
  descriptionEs: text("description_es").notNull(),
  descriptionEn: text("description_en").notNull(),
  graphJson: jsonb("graph_json").$type<StoredWorkflowGraph>().notNull(),
  isSystem: boolean("is_system").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const userCredentials = pgTable(
  "user_credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: credentialProviderEnum("provider").notNull(),
    label: varchar("label", { length: 120 }).notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyHint: varchar("key_hint", { length: 16 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("user_credentials_user_provider_idx").on(table.userId, table.provider),
  ]
);

export const workflowWebhooks = pgTable(
  "workflow_webhooks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    isActive: boolean("is_active").notNull().default(true),
    lastTriggeredAt: timestamp("last_triggered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("workflow_webhooks_wf_idx").on(table.workflowId)]
);

export const workflowRuns = pgTable(
  "workflow_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    triggeredBy: uuid("triggered_by").references(() => users.id, {
      onDelete: "set null",
    }),
    triggerType: triggerTypeEnum("trigger_type").notNull().default("MANUAL"),
    providerMode: providerModeEnum("provider_mode").notNull().default("MOCK"),
    status: runStatusEnum("status").notNull().default("RUNNING"),
    inputJson: jsonb("input_json").$type<Record<string, unknown>>(),
    outputJson: jsonb("output_json").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("workflow_runs_wf_started_idx").on(table.workflowId, table.startedAt),
    index("workflow_runs_team_status_idx").on(table.teamId, table.status),
  ]
);

export const nodeExecutions = pgTable(
  "node_executions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    nodeId: varchar("node_id", { length: 120 }).notNull(),
    nodeType: varchar("node_type", { length: 64 }).notNull(),
    nodeLabel: varchar("node_label", { length: 160 }).notNull(),
    status: nodeExecutionStatusEnum("status").notNull().default("PENDING"),
    inputJson: jsonb("input_json").$type<unknown>(),
    outputJson: jsonb("output_json").$type<unknown>(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms").notNull().default(0),
    estimatedTokens: integer("estimated_tokens").notNull().default(0),
    executionOrder: integer("execution_order").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("node_executions_run_order_idx").on(
      table.runId,
      table.executionOrder
    ),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 120 }).notNull(),
    resourceType: varchar("resource_type", { length: 64 }).notNull(),
    resourceId: varchar("resource_id", { length: 120 }).notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("audit_logs_team_created_idx").on(table.teamId, table.createdAt)]
);

export type TeamRole = (typeof teamRoleEnum.enumValues)[number];
export type WorkflowVisibility = (typeof workflowVisibilityEnum.enumValues)[number];
export type WorkflowStatus = (typeof workflowStatusEnum.enumValues)[number];
export type CredentialProvider = (typeof credentialProviderEnum.enumValues)[number];
export type TriggerType = (typeof triggerTypeEnum.enumValues)[number];
export type ProviderMode = (typeof providerModeEnum.enumValues)[number];
export type RunStatus = (typeof runStatusEnum.enumValues)[number];
export type NodeExecutionStatus = (typeof nodeExecutionStatusEnum.enumValues)[number];
