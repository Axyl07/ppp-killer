import type { Metadata } from "next";
import { BuilderClient } from "@/components/builder/builder-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "System Builder",
  description:
    "Assemble your Indian PC build with real-time millimeter clearances, wattage & UPS physics, and split/best-2/single-store INR pricing.",
};

export default async function BuildPage({
  searchParams,
}: {
  searchParams: Promise<{ l?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawLink = Array.isArray(params.l) ? params.l[0] : params.l;
  return <BuilderClient initialEncodedLink={rawLink ?? null} />;
}
