import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { createDb, detectDriverKind } from "../src/client.ts";
import { applyMigrations, type SqlExecutor } from "../src/migrate.ts";

function makePgliteExecutor(pg: PGlite): SqlExecutor {
  return {
    async exec(sqlText: string) {
      await pg.exec(sqlText);
    },
    async queryRows<T extends Record<string, unknown>>(sqlText: string, params?: unknown[]) {
      const res = await pg.query<T>(sqlText, params);
      return res.rows;
    },
  };
}

describe("@rig/db driver selection", () => {
  it("selects neon-http, pglite, or pg by URL", () => {
    expect(detectDriverKind("pglite://memory")).toBe("pglite");
    expect(
      detectDriverKind("postgresql://u:p@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb"),
    ).toBe("neon-http");
    expect(detectDriverKind("postgresql://postgres@127.0.0.1:54329/rigcraft")).toBe("pg");
  });

  it("uses node-postgres for Neon URLs when preferPg is true", async () => {
    const neonUrl = "postgresql://u:p@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb";
    const defaultHandle = createDb(neonUrl);
    expect(defaultHandle.driver).toBe("neon-http");
    await defaultHandle.close();

    const pgHandle = createDb(neonUrl, { preferPg: true });
    expect(pgHandle.driver).toBe("pg");
    await pgHandle.close();
  });
});

describe("@rig/db migrations on PGlite", () => {
  it("applies 0000_initial.sql from empty cleanly and idempotently", async () => {
    const pg = new PGlite();
    try {
      const executor = makePgliteExecutor(pg);
      const first = await applyMigrations(executor);
      expect(first).toEqual(["0000_initial.sql", "0001_part_image_url.sql"]);

      const second = await applyMigrations(executor);
      expect(second).toEqual([]);

      const tables = await pg.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name`,
      );
      expect(tables.rows.map((r) => r.table_name)).toEqual([
        "_rig_migrations",
        "brands",
        "listings",
        "part_price_daily",
        "parts",
        "price_observations",
        "retailers",
        "scrape_runs",
        "shared_builds",
      ]);

      const views = await pg.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.views WHERE table_schema = 'public'`,
      );
      expect(views.rows.map((r) => r.table_name)).toEqual(["part_offers_current"]);
    } finally {
      await pg.close();
    }
  });

  it("enforces partial unique index price_obs_one_open and filters part_offers_current", async () => {
    const pg = new PGlite();
    try {
      await applyMigrations(makePgliteExecutor(pg));

      await pg.exec(`
        INSERT INTO brands (id, name) VALUES ('msi', 'MSI');
        INSERT INTO parts (id, short_id, category, brand_id, name, mpns, specs)
        VALUES ('gpu-msi-rtx-5070', 1, 'gpu', 'msi', 'MSI RTX 5070', ARRAY['RTX5070'], '{}'::jsonb);
        INSERT INTO retailers (id, name, base_url, platform, enabled)
        VALUES ('primeabgb', 'PrimeABGB', 'https://www.primeabgb.com', 'woocommerce', true);
        INSERT INTO listings (retailer_id, retailer_sku, url, title_raw, part_id, match_method, match_status, price_inr, stock, source, first_seen_at, last_seen_at)
        VALUES
          ('primeabgb', 'SKU-1', 'https://www.primeabgb.com/p/1', 'MSI RTX 5070', 'gpu-msi-rtx-5070', 'mpn', 'auto', 59999, 'in_stock', 'scrape', now(), now()),
          ('primeabgb', 'SKU-2', 'https://www.primeabgb.com/p/2', 'MSI RTX 5070 Suspect', 'gpu-msi-rtx-5070', 'mpn', 'auto', 999, 'in_stock', 'scrape', now(), now());
        UPDATE listings SET price_flag = 'suspect' WHERE retailer_sku = 'SKU-2';
      `);

      const offers = await pg.query<{ retailer_id: string; price_inr: number }>(
        "SELECT retailer_id, price_inr FROM part_offers_current",
      );
      expect(offers.rows).toEqual([{ retailer_id: "primeabgb", price_inr: 59999 }]);

      await pg.exec(`
        INSERT INTO price_observations (listing_id, price_inr, stock, valid_from, valid_to, source)
        VALUES (1, 59999, 'in_stock', now(), NULL, 'scrape');
      `);

      await expect(
        pg.exec(`
          INSERT INTO price_observations (listing_id, price_inr, stock, valid_from, valid_to, source)
          VALUES (1, 58999, 'in_stock', now(), NULL, 'scrape');
        `),
      ).rejects.toThrow();
    } finally {
      await pg.close();
    }
  });
});
