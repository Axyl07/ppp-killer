import { checkDbHealth } from "@rig/db";
import { NextResponse } from "next/server";
import { getNow } from "@/lib/now";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await checkDbHealth();
  return NextResponse.json(
    {
      ok: db === "up",
      db,
      catalogGeneratedAt: getNow().toISOString(),
    },
    { status: 200 },
  );
}
