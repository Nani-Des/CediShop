import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

/**
 * DATABASE_URL set   → real Postgres (Supabase / Neon) — use this in production.
 * DATABASE_URL unset → embedded PGlite stored in ./.data/pglite, for zero-setup local dev.
 * Both speak the same Postgres dialect, so queries are identical.
 */
function createDb(): DB {
  const url = process.env.DATABASE_URL;
  if (url) {
    // prepare: false keeps it compatible with Supabase's transaction pooler.
    return drizzlePostgres(postgres(url, { prepare: false }), { schema });
  }
  const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  return drizzlePglite(client, { schema }) as unknown as DB;
}

// Reuse one connection across hot reloads in dev.
const globalForDb = globalThis as unknown as { __cedishopDb?: DB };
export const db = globalForDb.__cedishopDb ?? createDb();
if (process.env.NODE_ENV !== "production") globalForDb.__cedishopDb = db;

export { schema };
