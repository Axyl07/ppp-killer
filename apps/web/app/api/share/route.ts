import { getDb, parts, sharedBuilds } from "@rig/db";
import {
  BuildV1Schema,
  collectBuildPartIds,
  computeBuildSlug,
  SHARE_PAYLOAD_MAX_BYTES,
} from "@rig/schema";
import { inArray } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawText = await request.text();
  const byteLength = Buffer.byteLength(rawText, "utf8");
  if (byteLength > SHARE_PAYLOAD_MAX_BYTES) {
    return NextResponse.json(
      { error: `Payload exceeds ${SHARE_PAYLOAD_MAX_BYTES} byte limit` },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BuildV1Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid BuildV1 payload", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const build = parsed.data;
  const referencedIds = collectBuildPartIds(build);
  if (referencedIds.length === 0) {
    return NextResponse.json({ error: "Cannot share an empty build" }, { status: 400 });
  }

  const db = getDb();
  const existingParts = await db
    .select({ id: parts.id })
    .from(parts)
    .where(inArray(parts.id, referencedIds));

  const existingSet = new Set(existingParts.map((p) => p.id));
  const unknownIds = referencedIds.filter((id) => !existingSet.has(id));
  if (unknownIds.length > 0) {
    return NextResponse.json(
      { error: `Unknown part ID(s): ${unknownIds.join(", ")}` },
      { status: 400 },
    );
  }

  const slug = computeBuildSlug(build);
  await db
    .insert(sharedBuilds)
    .values({
      slug,
      build,
    })
    .onConflictDoNothing({ target: sharedBuilds.slug });

  return NextResponse.json(
    {
      slug,
      url: `/b/${slug}`,
    },
    { status: 200 },
  );
}
