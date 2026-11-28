import { Pool } from "pg";
import { detectDriverKind, resolveDatabaseUrl } from "./client.ts";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB CI cap per execution-plan.html §7

async function main() {
  const url = resolveDatabaseUrl();
  if (detectDriverKind(url) !== "pg") {
    console.log("db:size check runs against node-postgres targets; skipping non-pg driver.");
    return;
  }

  const pool = new Pool({ connectionString: url });
  try {
    const dbRes = await pool.query<{ bytes: string; pretty: string }>(
      "SELECT pg_database_size(current_database())::text AS bytes, pg_size_pretty(pg_database_size(current_database())) AS pretty",
    );
    const totalBytes = Number(dbRes.rows[0]?.bytes ?? "0");
    const pretty = dbRes.rows[0]?.pretty ?? "0 bytes";

    const tablesRes = await pool.query<{ name: string; pretty: string }>(
      `SELECT relname AS name, pg_size_pretty(pg_total_relation_size(relid)) AS pretty
       FROM pg_catalog.pg_statio_user_tables
       ORDER BY pg_total_relation_size(relid) DESC`,
    );

    console.log(`Database total size: ${pretty} (${totalBytes} bytes, cap 50 MB)`);
    for (const row of tablesRes.rows) {
      console.log(`  - ${row.name}: ${row.pretty}`);
    }

    if (totalBytes > MAX_BYTES) {
      console.error(`Database size ${pretty} exceeds 50 MB CI cap.`);
      process.exit(1);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("db:size failed:", err);
  process.exit(1);
});
