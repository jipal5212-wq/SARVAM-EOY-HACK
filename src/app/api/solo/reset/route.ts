import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { resetSoloTimer, toSoloView } from "@/lib/solo";

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const session = await resetSoloTimer(guestId);
  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
