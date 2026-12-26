import { PART_CATEGORIES, type PartCategory } from "@rig/schema";
import { type NextRequest, NextResponse } from "next/server";
import { buildCategoryCatalogSnapshot, buildCompactCategoryCatalog } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
  "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
  "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

export async function GET(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category") ?? "";
  if (!PART_CATEGORIES.includes(category as PartCategory)) {
    return NextResponse.json({ error: "Invalid or missing category parameter" }, { status: 400 });
  }

  const isCompact = request.nextUrl.searchParams.get("compact") === "1";
  if (isCompact) {
    const payload = await buildCompactCategoryCatalog(category as PartCategory);
    return NextResponse.json(payload, { status: 200, headers: CACHE_HEADERS });
  }

  const snapshot = await buildCategoryCatalogSnapshot(category as PartCategory);
  return NextResponse.json(snapshot, { status: 200, headers: CACHE_HEADERS });
}
