import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { startSoloTimer, toSoloView } from "@/lib/solo";
import { triggerSoloEditorialAgent } from "@/lib/solo-editorial";

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const session = await startSoloTimer(guestId);

  if (session.problem && (session.editorialStatus === "idle" || session.editorialStatus === "error")) {
    const limit = checkRateLimit(`solo_editorial:${guestId}`, 6, 60_000);
    if (limit.ok) {
      triggerSoloEditorialAgent(guestId, true);
    }
  }

  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
