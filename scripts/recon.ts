import robotsParser from "robots-parser";
import { fetch } from "undici";

interface StoreProbe {
  id: string;
  baseUrl: string;
  categoryPath: string;
  jsonProbePath?: string;
}

const STORES: StoreProbe[] = [
  {
    id: "primeabgb",
    baseUrl: "https://www.primeabgb.com",
    categoryPath: "/buy-online-price-india/graphic-cards-gpu/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "mdcomputers",
    baseUrl: "https://mdcomputers.in",
    categoryPath: "/graphics-card",
  },
  {
    id: "vedant",
    baseUrl: "https://www.vedantcomputers.com",
    categoryPath: "/pc-components/gpu",
  },
  {
    id: "elitehubs",
    baseUrl: "https://elitehubs.com",
    categoryPath: "/collections/graphic-cards",
    jsonProbePath: "/products.json?limit=1",
  },
  {
    id: "vishalperipherals",
    baseUrl: "https://vishalperipherals.com",
    categoryPath: "/collections/graphic-cards",
    jsonProbePath: "/products.json?limit=1",
  },
  {
    id: "clarion",
    baseUrl: "https://clarioncomputers.in",
    categoryPath: "/",
  },
  {
    id: "tpstech",
    baseUrl: "https://www.tpstech.in",
    categoryPath: "/",
    jsonProbePath: "/products.json?limit=1",
  },
  {
    id: "pcstudio",
    baseUrl: "https://www.pcstudio.in",
    categoryPath: "/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "sclgaming",
    baseUrl: "https://sclgaming.in",
    categoryPath: "/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "networkitstore",
    baseUrl: "https://networkitstore.in",
    categoryPath: "/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "tlggaming",
    baseUrl: "https://tlggaming.com",
    categoryPath: "/",
  },
  {
    id: "theitdepot",
    baseUrl: "https://www.theitdepot.com",
    categoryPath: "/",
  },
  {
    id: "gamesncomps",
    baseUrl: "https://gamesncomps.com",
    categoryPath: "/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "varietyinfotech",
    baseUrl: "https://varietyinfotech.com",
    categoryPath: "/",
    jsonProbePath: "/wp-json/wc/store/v1/products?per_page=1",
  },
  {
    id: "computechstore",
    baseUrl: "https://computechstore.in",
    categoryPath: "/",
  },
];

const UA = "RigCraftIN-PriceBot/1.0 (+https://rigcraft.in/about/methodology)";
const DELAY_MS = 1500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function detectChallenge(status: number, body: string): string | null {
  if (status === 403) return "http-403";
  if (status === 429) return "http-429";
  if (/Just a moment|cf-chl|Attention Required! \| Cloudflare/i.test(body)) {
    return "cloudflare-challenge";
  }
  return null;
}

async function probeStore(store: StoreProbe) {
  const robotsUrl = new URL("/robots.txt", store.baseUrl).toString();
  let robotsText = "";
  try {
    const rRes = await fetch(robotsUrl, {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(15000),
    });
    if (rRes.ok) robotsText = await rRes.text();
  } catch {
    robotsText = "";
  }
  const robots = robotsParser(robotsUrl, robotsText);
  await sleep(DELAY_MS);

  const catUrl = new URL(store.categoryPath, store.baseUrl).toString();
  const catAllowed = robots.isAllowed(catUrl, UA) ?? true;
  let catResult: Record<string, unknown> = { url: catUrl, robotsAllowed: catAllowed };
  if (catAllowed) {
    try {
      const res = await fetch(catUrl, {
        headers: { "user-agent": UA },
        signal: AbortSignal.timeout(20000),
      });
      const body = await res.text();
      catResult = {
        ...catResult,
        status: res.status,
        server: res.headers.get("server"),
        sizeBytes: Buffer.byteLength(body),
        hasJsonLd: /application\/ld\+json/i.test(body),
        challenge: detectChallenge(res.status, body),
      };
    } catch (err) {
      catResult = { ...catResult, error: err instanceof Error ? err.message : String(err) };
    }
  }

  let jsonResult: Record<string, unknown> | undefined;
  if (store.jsonProbePath) {
    await sleep(DELAY_MS);
    const jsonUrl = new URL(store.jsonProbePath, store.baseUrl).toString();
    const jsonAllowed = robots.isAllowed(jsonUrl, UA) ?? true;
    jsonResult = { url: jsonUrl, robotsAllowed: jsonAllowed };
    if (jsonAllowed) {
      try {
        const res = await fetch(jsonUrl, {
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(20000),
        });
        const body = await res.text();
        jsonResult = {
          ...jsonResult,
          status: res.status,
          sizeBytes: Buffer.byteLength(body),
          challenge: detectChallenge(res.status, body),
        };
      } catch (err) {
        jsonResult = { ...jsonResult, error: err instanceof Error ? err.message : String(err) };
      }
    }
  }

  return {
    store: store.id,
    probedAt: new Date().toISOString(),
    category: catResult,
    json: jsonResult,
  };
}

async function main() {
  const results = [];
  for (const store of STORES) {
    const result = await probeStore(store);
    results.push(result);
    await sleep(DELAY_MS);
  }
  console.log(
    JSON.stringify(
      { runner: process.env.GITHUB_ACTIONS ? "github-actions" : "local", results },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
