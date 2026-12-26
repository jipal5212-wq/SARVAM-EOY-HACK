import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { saveSoloCode } from "@/lib/solo";

const schema = z.object({
  code: z.string().max(60000),
  problemKey: z.string().max(20).optional(),
});

export async function PUT(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Code exceeds maximum size." }, { status: 400 });
  }
  await saveSoloCode(guestId, parsed.data.code, parsed.data.problemKey);
  const res = NextResponse.json({ ok: true });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
