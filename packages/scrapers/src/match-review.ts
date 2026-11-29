import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { createDb, listings } from "@rig/db";
import { eq } from "drizzle-orm";
import { loadMatchOverrides, REPO_ROOT } from "./catalog-loader.ts";

async function main() {
  const dbHandle = createDb();
  const overrides = loadMatchOverrides();
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  try {
    const pending = await dbHandle.db
      .select()
      .from(listings)
      .where(eq(listings.matchStatus, "pending"))
      .limit(50);

    if (pending.length === 0) {
      console.log("No pending listings awaiting review.");
      return;
    }

    let changed = 0;
    for (const row of pending) {
      const key = `${row.retailerId}:${row.retailerSku}`;
      console.log(`\n[${key}] "${row.titleRaw}"`);
      console.log(`  Suggested partId: ${row.partId ?? "(none)"} (score ${row.matchScore ?? 0})`);
      const answer = (
        await rl.question("Action: [y] confirm suggested, [r] reject, [partId] custom, [s] skip: ")
      ).trim();

      if (answer === "y" && row.partId) {
        overrides[key] = row.partId;
        changed += 1;
      } else if (answer === "r") {
        overrides[key] = "reject";
        changed += 1;
      } else if (answer.length > 3 && answer !== "s") {
        overrides[key] = answer;
        changed += 1;
      }
    }

    if (changed > 0) {
      const dest = join(REPO_ROOT, "data/match-overrides.json");
      writeFileSync(dest, `${JSON.stringify(overrides, null, 2)}\n`, "utf8");
      console.log(`Updated ${dest} with ${changed} override(s).`);
    }
  } finally {
    rl.close();
    await dbHandle.close();
  }
}

await main();
