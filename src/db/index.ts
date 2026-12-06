import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

function createDb(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add your Supabase transaction-pooler connection string to .env.local.");
  }
  // prepare: false is required by Supabase's transaction pooler (port 6543).
  return drizzle(postgres(url, { prepare: false }), { schema });
}

// Reuse one connection pool across hot reloads in dev.
const globalForDb = globalThis as unknown as { __cedishopDb?: DB };
export const db = globalForDb.__cedishopDb ?? createDb();
if (process.env.NODE_ENV !== "production") globalForDb.__cedishopDb = db;

export { schema };
