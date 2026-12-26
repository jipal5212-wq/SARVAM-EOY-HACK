import { after, NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { getSoloSession, setSoloGaveUp, toSoloView } from "@/lib/solo";
import { isEditorialStale, runSoloEditorialAgent } from "@/lib/solo-editorial";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const existing = await getSoloSession(guestId);
  if (!existing.problem) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  const session = await setSoloGaveUp(guestId);
  const needsEditorial =
    session.editorialStatus === "idle" ||
    session.editorialStatus === "error" ||
    (session.editorialStatus === "preparing" && isEditorialStale(session.editorialStartedAt));

  if (needsEditorial) {
    const limit = checkDualRateLimit("solo_editorial", `guest:${guestId}`, getClientIp(req), 6, 60_000);
    if (limit.ok) {
      after(() => runSoloEditorialAgent(guestId, true));
    }
  }

  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
