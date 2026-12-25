import type { OptimizerMode } from "@rig/pricing";
import { BuildV1Schema, collectBuildPartIds } from "@rig/schema";
import { NextResponse } from "next/server";
import { renderBuildSheetResponse } from "@/lib/card-renderer";
import { hydrateBuildForExport } from "@/lib/share-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_MODES = new Set<OptimizerMode>(["split", "best_two", "single_store"]);

export async function POST(request: Request) {
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (Buffer.byteLength(rawText, "utf8") > 8 * 1024) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const wrapper =
    parsedJson && typeof parsedJson === "object" && "build" in parsedJson
      ? (parsedJson as { build: unknown; mode?: unknown })
      : { build: parsedJson, mode: "split" };

  const parsedBuild = BuildV1Schema.safeParse(wrapper.build);
  if (!parsedBuild.success) {
    return NextResponse.json({ error: "Invalid build payload" }, { status: 400 });
  }

  const partIds = collectBuildPartIds(parsedBuild.data);
  if (partIds.length === 0) {
    return NextResponse.json({ error: "Build must contain at least one part" }, { status: 400 });
  }

  const mode: OptimizerMode =
    typeof wrapper.mode === "string" && VALID_MODES.has(wrapper.mode as OptimizerMode)
      ? (wrapper.mode as OptimizerMode)
      : "split";

  const hydrated = await hydrateBuildForExport(parsedBuild.data, {
    slug: "build",
    mode,
  });

  const slugName = (parsedBuild.data.name ?? "rigcraft-build")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

  return renderBuildSheetResponse(hydrated, {
    filename: `${slugName || "rigcraft-build"}-sheet.png`,
  });
}
