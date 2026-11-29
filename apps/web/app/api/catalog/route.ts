import { NextResponse } from "next/server";
import { buildCatalogSnapshot } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await buildCatalogSnapshot();
  return NextResponse.json(snapshot, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
