import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { getSoloSession, toSoloView } from "@/lib/solo";

export async function GET(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const session = await getSoloSession(guestId);
  const res = NextResponse.json(
    { solo: toSoloView(session) },
    { headers: { "Cache-Control": "no-store" } }
  );
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
