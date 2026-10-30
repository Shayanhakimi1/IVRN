import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/shared/config/env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** A database handle or an open transaction; services accept either. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

type Holder = { pool?: Pool; db?: Db };
// Survive hot reloads in development without leaking connection pools.
const holder = globalThis as typeof globalThis & { __webphysioDb?: Holder };
holder.__webphysioDb ??= {};

export function getPool(): Pool {
  const h = holder.__webphysioDb!;
  if (!h.pool) {
    h.pool = new Pool({ connectionString: env().DATABASE_URL, max: 10 });
  }
  return h.pool;
}

export function getDb(): Db {
  const h = holder.__webphysioDb!;
  if (!h.db) {
    h.db = drizzle(getPool(), { schema });
  }
  return h.db;
}

export async function closeDb(): Promise<void> {
  const h = holder.__webphysioDb!;
  await h.pool?.end();
  h.pool = undefined;
  h.db = undefined;
}
