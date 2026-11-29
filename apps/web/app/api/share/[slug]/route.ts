import { NextResponse } from "next/server";
import { getSharedBuildRecord } from "@/lib/share-server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const record = await getSharedBuildRecord(slug, true);
  if (!record) {
    return NextResponse.json({ error: "Shared build not found" }, { status: 404 });
  }

  return NextResponse.json(
    {
      slug: record.slug,
      build: record.build,
      createdAt: record.createdAt.toISOString(),
      hits: record.hits,
    },
    { status: 200 },
  );
}
