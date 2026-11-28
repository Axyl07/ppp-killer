import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";
import { detectDriverKind, resolveDatabaseUrl } from "./client.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = join(__dirname, "../migrations");

export interface SqlExecutor {
  exec(sqlText: string): Promise<void>;
  queryRows<T extends Record<string, unknown>>(sqlText: string, params?: unknown[]): Promise<T[]>;
}

export function listMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export async function applyMigrations(executor: SqlExecutor): Promise<string[]> {
  await executor.exec(`
    CREATE TABLE IF NOT EXISTS _rig_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const appliedRows = await executor.queryRows<{ name: string }>(
    "SELECT name FROM _rig_migrations ORDER BY name ASC",
  );
  const applied = new Set(appliedRows.map((r) => r.name));
  const newlyApplied: string[] = [];

  for (const file of listMigrationFiles()) {
    if (applied.has(file)) continue;
    const sqlText = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    await executor.exec("BEGIN;");
    try {
      await executor.exec(sqlText);
      const escaped = file.replace(/'/g, "''");
      await executor.exec(`INSERT INTO _rig_migrations (name) VALUES ('${escaped}');`);
      await executor.exec("COMMIT;");
      newlyApplied.push(file);
    } catch (err) {
      await executor.exec("ROLLBACK;");
      throw err;
    }
  }

  return newlyApplied;
}

export async function migrateDatabase(url?: string): Promise<string[]> {
  const resolved = resolveDatabaseUrl(url);
  const driver = detectDriverKind(resolved);

  if (driver === "pglite") {
    throw new Error("Pass a PGlite executor to applyMigrations() directly.");
  }

  if (driver === "neon-http") {
    const queryFn = neon(resolved);
    const executor: SqlExecutor = {
      async exec(sqlText: string) {
        const statements = sqlText
          .split(/;\s*(?:\r?\n|$)/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const stmt of statements) {
          if (stmt === "BEGIN" || stmt === "COMMIT" || stmt === "ROLLBACK") continue;
          await queryFn.query(stmt);
        }
      },
      async queryRows<T extends Record<string, unknown>>(sqlText: string, params?: unknown[]) {
        const rows = await queryFn.query(sqlText, params ?? []);
        return rows as unknown as T[];
      },
    };
    return applyMigrations(executor);
  }

  const pool = new Pool({ connectionString: resolved });
  try {
    const client = await pool.connect();
    try {
      const executor: SqlExecutor = {
        async exec(sqlText: string) {
          await client.query(sqlText);
        },
        async queryRows<T extends Record<string, unknown>>(sqlText: string, params?: unknown[]) {
          const res = await client.query<T>(sqlText, params);
          return res.rows;
        },
      };
      return await applyMigrations(executor);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
