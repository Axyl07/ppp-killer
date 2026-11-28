import { migrateDatabase } from "./migrate.ts";

async function main() {
  const applied = await migrateDatabase();
  if (applied.length === 0) {
    console.log("Database migrations up to date (0 new migrations).");
  } else {
    console.log(`Applied ${applied.length} migration(s): ${applied.join(", ")}`);
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
