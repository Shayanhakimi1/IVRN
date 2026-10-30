import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { loadTestEnv } from "./load-env";

/** Applies all migrations to the test database once per run, as the schema-owner role. */
export default async function setup() {
  const { migrator } = loadTestEnv();
  const pool = new Pool({ connectionString: migrator, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(__dirname, "../../migrations") });
  } finally {
    await pool.end();
  }
}
