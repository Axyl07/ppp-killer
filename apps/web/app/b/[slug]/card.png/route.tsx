import { NextResponse } from "next/server";
import { renderBuildCardResponse, renderBuildSheetResponse } from "@/lib/card-renderer";
import { getHydratedSharedBuild } from "@/lib/share-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const shared = await getHydratedSharedBuild(slug, false);
  if (!shared) {
    return NextResponse.json({ error: "Shared build not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";
  const format = url.searchParams.get("format");

  if (format === "sheet") {
    return renderBuildSheetResponse(shared, {
      filename: `rigcraft-${shared.slug}-sheet.png`,
    });
  }

  return renderBuildCardResponse(shared, { download });
}
