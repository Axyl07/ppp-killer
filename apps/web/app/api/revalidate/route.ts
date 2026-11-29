import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const RevalidateBodySchema = z.object({
  tags: z.array(z.string().min(1).max(120)).min(1).max(20),
});

export async function POST(request: Request) {
  const expectedSecret = process.env.REVALIDATE_SECRET;
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!expectedSecret || !token || token !== expectedSecret) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = RevalidateBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Expected { tags: string[] }" }, { status: 400 });
  }

  for (const tag of parsed.data.tags) {
    revalidateTag(tag, { expire: 0 });
  }

  return NextResponse.json({ ok: true, revalidated: parsed.data.tags }, { status: 200 });
}
