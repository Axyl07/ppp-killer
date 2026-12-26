import { APP_NAME } from "@rig/schema";
import type { Metadata } from "next";
import { RecommendClient } from "@/components/recommend/recommend-client";
import { buildCatalogSnapshot } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Build Recommender — ${APP_NAME}`,
  description:
    "Deterministic Indian PC build recommender grounded in physical compatibility, wattage physics, and live INR pricing.",
};

export default async function RecommendPage() {
  const raw = await buildCatalogSnapshot();
  // Strip unused mpns/specSources & non-live offers from RSC payload to slash SSR HTML weight
  const leanSnapshot = {
    ...raw,
    parts: raw.parts.map((p) => ({
      ...p,
      mpns: [],
      specSources: [],
      offers: p.best ? [p.best] : [],
    })),
  };
  return <RecommendClient snapshot={leanSnapshot} />;
}
