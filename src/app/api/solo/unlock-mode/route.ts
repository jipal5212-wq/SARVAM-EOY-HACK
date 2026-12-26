import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { setSoloDemoUnlocked, toSoloView } from "@/lib/solo";

const schema = z.object({
  demoUnlocked: z.boolean(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  const session = await setSoloDemoUnlocked(guestId, parsed.data.demoUnlocked);
  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
