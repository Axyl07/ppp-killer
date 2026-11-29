import { NextResponse } from "next/server";
import { getPartHistory, type HistoryRange } from "@/lib/part-history-server";

export const dynamic = "force-dynamic";

function parseRange(raw: string | null): HistoryRange {
  if (raw === "30d" || raw === "90d" || raw === "all") return raw;
  return "90d";
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const range = parseRange(url.searchParams.get("range"));

  const payload = await getPartHistory(id, range);
  if (!payload) {
    return NextResponse.json({ error: "Part not found" }, { status: 404 });
  }

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
    },
  });
}
