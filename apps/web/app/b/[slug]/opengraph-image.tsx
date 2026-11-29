import { NextResponse } from "next/server";
import { renderBuildCardResponse } from "@/lib/card-renderer";
import { getHydratedSharedBuild } from "@/lib/share-server";

export const runtime = "nodejs";
export const alt = "RigCraft IN Shared PC Build Summary Card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shared = await getHydratedSharedBuild(slug, false);
  if (!shared) {
    return new NextResponse("Not found", { status: 404 });
  }
  return renderBuildCardResponse(shared);
}
