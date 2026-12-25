import { type NextRequest, NextResponse } from "next/server";
import { buildCatalogSnapshot } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const rawIds = request.nextUrl.searchParams.get("ids") ?? "";
  const includeIds = rawIds
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 80)
    .slice(0, 30);

  const snapshot = await buildCatalogSnapshot(includeIds.length > 0 ? { includeIds } : undefined);
  return NextResponse.json(snapshot, {
    status: 200,
    headers: {
      "Cache-Control":
        includeIds.length > 0
          ? "public, s-maxage=300, stale-while-revalidate=3600"
          : "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
