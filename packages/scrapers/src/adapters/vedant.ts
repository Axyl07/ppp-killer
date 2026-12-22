import type { PoliteHttp } from "../polite-http.ts";
import type { RawListing, RawPage, StoreAdapter, StoreCategoryRoute } from "../types.ts";
import { parseOpenCartPage } from "./mdcomputers.ts";

export function parseVedantPage(page: RawPage): RawListing[] {
  return parseOpenCartPage(page, "https://www.vedantcomputers.com");
}

/**
 * Curated Vedant Computers category paths that strictly comply with robots.txt:
 * Vedant disallows ?page=$, ?sort=, ?order=, ?limit=, ?filter_*.
 * We fetch only clean category base pages (no disallowed query params).
 */
const VEDANT_CATEGORIES: StoreCategoryRoute[] = [
  {
    category: "cpu",
    url: "https://www.vedantcomputers.com/pc-components/processor",
    fixtureFiles: ["cpu-page-1.html"],
  },
  {
    category: "motherboard",
    url: "https://www.vedantcomputers.com/pc-components/motherboard",
  },
  {
    category: "memory",
    url: "https://www.vedantcomputers.com/pc-components/memory",
  },
  {
    category: "storage",
    url: "https://www.vedantcomputers.com/pc-components/storage/solid-state-drive",
  },
  {
    category: "gpu",
    url: "https://www.vedantcomputers.com/pc-components/gpu",
    fixtureFiles: ["gpu-page-1.html"],
  },
  {
    category: "case",
    url: "https://www.vedantcomputers.com/pc-components/cabinet",
  },
  {
    category: "psu",
    url: "https://www.vedantcomputers.com/pc-components/smps",
    fixtureFiles: ["psu-page-1.html"],
  },
  {
    category: "cpu_cooler",
    url: "https://www.vedantcomputers.com/pc-components/fans-and-cooling/cpu-cooler",
  },
  {
    category: "monitor",
    url: "https://www.vedantcomputers.com/pc-components/monitor",
  },
];

export const vedantAdapter: StoreAdapter = {
  id: "vedant",
  name: "Vedant Computers",
  baseUrl: "https://www.vedantcomputers.com",
  platform: "opencart",
  parserVersion: "vedant-opencart-v1",
  source: "html",
  minDelayMs: 4000,
  categories: VEDANT_CATEGORIES,

  async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
    if (http.isFixtureMode()) {
      const files = route.fixtureFiles ?? [];
      for (let i = 0; i < files.length; i += 1) {
        const filename = files[i];
        if (!filename) continue;
        const res = http.readFixture("vedant", filename);
        yield {
          url: res.url,
          category: route.category,
          pageNumber: i + 1,
          contentType: "html",
          body: res.body,
          headers: res.headers,
        };
      }
      return;
    }

    // Fetch clean base category page only (no ?page=/sort=/limit=/filter_* per robots.txt)
    const res = await http.get(route.url, {
      recordKey: {
        storeId: "vedant",
        filename: `${route.category}-page-1.html`,
      },
    });
    yield {
      url: route.url,
      category: route.category,
      pageNumber: 1,
      contentType: "html",
      body: res.body,
      headers: res.headers,
    };
  },

  parse: parseVedantPage,
};
