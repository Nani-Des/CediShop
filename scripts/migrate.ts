import "./load-env";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const migrationsFolder = "./drizzle";

async function main() {
  // Prefer a direct (non-pooled) connection for schema changes when provided.
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;

  if (url) {
    const client = postgres(url, { max: 1, prepare: false });
    await migratePostgres(drizzle(client), { migrationsFolder });
    await client.end();
    console.log("✔ Migrations applied (Postgres)");
  } else {
    const { db } = await import("../src/db");
    await migratePglite(db as unknown as PgliteDatabase, { migrationsFolder });
    console.log("✔ Migrations applied (local PGlite)");
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
