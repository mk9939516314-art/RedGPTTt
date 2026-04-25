import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

/**
 * Lazy-initialised database client.
 *
 * Validates DATABASE_URL on FIRST USE so the server can boot even when the
 * database isn't configured yet (e.g. fresh Render deploy before the user
 * pastes their connection string). Routes that hit the DB will error
 * gracefully; static asset serving and /api/healthz keep working.
 */

let _pool: pg.Pool | null = null;
let _db: NodePgDatabase<typeof schema> | null = null;

function resolveConnectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL must be set. Did you forget to provision a database?",
    );
  }
  return url;
}

function getPool(): pg.Pool {
  if (_pool) return _pool;
  _pool = new Pool({ connectionString: resolveConnectionString() });
  return _pool;
}

function getDb(): NodePgDatabase<typeof schema> {
  if (_db) return _db;
  _db = drizzle(getPool(), { schema });
  return _db;
}

/**
 * Proxy-backed exports preserve the `import { db, pool } from "@workspace/db"`
 * call sites unchanged while deferring connection setup until first use.
 */
export const pool: pg.Pool = new Proxy({} as pg.Pool, {
  get(_target, prop, receiver) {
    const real = getPool();
    const value = Reflect.get(real as unknown as object, prop, receiver);
    return typeof value === "function" ? value.bind(real) : value;
  },
}) as pg.Pool;

export const db: NodePgDatabase<typeof schema> = new Proxy(
  {} as NodePgDatabase<typeof schema>,
  {
    get(_target, prop, receiver) {
      const real = getDb();
      const value = Reflect.get(real as unknown as object, prop, receiver);
      return typeof value === "function" ? value.bind(real) : value;
    },
  },
) as NodePgDatabase<typeof schema>;

export * from "./schema";
