import { NextResponse } from "next/server";
import { renderBuildCardResponse } from "@/lib/card-renderer";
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
  return renderBuildCardResponse(shared, { download });
}
