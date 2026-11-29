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
  const snapshot = await buildCatalogSnapshot();
  return <RecommendClient snapshot={snapshot} />;
}
