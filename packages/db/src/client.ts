import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

export const DEFAULT_LOCAL_DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/rigcraft";

export type DbDriverKind = "neon-http" | "pg" | "pglite";

export function detectDriverKind(url: string): DbDriverKind {
  if (url.startsWith("pglite:")) return "pglite";
  if (url.includes("neon.tech")) return "neon-http";
  return "pg";
}

export function resolveDatabaseUrl(explicitUrl?: string): string {
  return explicitUrl ?? process.env.DATABASE_URL ?? DEFAULT_LOCAL_DATABASE_URL;
}

export type NeonDb = ReturnType<typeof drizzleNeon<typeof schema>>;
export type PgDb = ReturnType<typeof drizzlePg<typeof schema>>;
export type AppDb = NeonDb | PgDb;

let cachedUrl: string | null = null;
let cachedDb: AppDb | null = null;
let cachedPool: Pool | null = null;

export interface CreateDbOptions {
  preferPg?: boolean;
}

export function createDb(
  url?: string,
  options?: CreateDbOptions,
): {
  db: AppDb;
  driver: "neon-http" | "pg";
  close: () => Promise<void>;
} {
  const resolved = resolveDatabaseUrl(url);
  const kind = detectDriverKind(resolved);

  if (kind === "pglite") {
    throw new Error("Use createPgliteDb() from @rig/db/pglite (or test helper) for pglite: URLs.");
  }

  if (kind === "neon-http" && !options?.preferPg) {
    const client = neon(resolved);
    const db = drizzleNeon(client, { schema });
    return { db, driver: "neon-http", close: async () => {} };
  }

  const pool = new Pool({ connectionString: resolved, max: 5 });
  const db = drizzlePg(pool, { schema });
  return {
    db,
    driver: "pg",
    close: async () => {
      await pool.end();
    },
  };
}

export function getDb(): AppDb {
  const resolved = resolveDatabaseUrl();
  if (cachedDb && cachedUrl === resolved) {
    return cachedDb;
  }
  if (cachedPool) {
    void cachedPool.end();
    cachedPool = null;
  }
  const kind = detectDriverKind(resolved);
  if (kind === "neon-http") {
    cachedDb = drizzleNeon(neon(resolved), { schema });
    cachedUrl = resolved;
    return cachedDb;
  }
  cachedPool = new Pool({ connectionString: resolved, max: 5 });
  cachedDb = drizzlePg(cachedPool, { schema });
  cachedUrl = resolved;
  return cachedDb;
}

export async function checkDbHealth(url?: string): Promise<"up" | "down"> {
  try {
    const db = url ? createDb(url) : null;
    if (db) {
      try {
        await db.db.execute(sql`SELECT 1`);
        return "up";
      } finally {
        await db.close();
      }
    }
    await getDb().execute(sql`SELECT 1`);
    return "up";
  } catch {
    return "down";
  }
}
