import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type NeonDb = ReturnType<typeof drizzleNeon<typeof schema>>;
type PgDb = ReturnType<typeof drizzlePg<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __nexoflowDb?: NeonDb | PgDb;
  __nexoflowPool?: Pool;
};

function createDb(): NeonDb | PgDb {
  const connectionString =
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/nexoflow";

  const isLocalOrPg =
    process.env.DB_DRIVER === "pg" ||
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1") ||
    !connectionString.includes("neon.tech");

  if (isLocalOrPg) {
    const pool =
      globalForDb.__nexoflowPool ??
      new Pool({
        connectionString,
        max: 10,
      });
    globalForDb.__nexoflowPool = pool;
    return drizzlePg(pool, { schema });
  }

  const sql = neon(connectionString);
  return drizzleNeon(sql, { schema });
}

export const db = (globalForDb.__nexoflowDb ??= createDb()) as PgDb;

export async function closeDbPool() {
  if (globalForDb.__nexoflowPool) {
    await globalForDb.__nexoflowPool.end();
    globalForDb.__nexoflowPool = undefined;
    globalForDb.__nexoflowDb = undefined;
  }
}
