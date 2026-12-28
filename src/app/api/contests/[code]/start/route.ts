import { NextRequest, NextResponse } from "next/server";
import { startContest, toContestView } from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

function withHeaders(res: NextResponse, guestId: string, isNew: boolean, req: NextRequest): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_start", actorId, getClientIp(req), 10, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many requests. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  const { code } = await context.params;
  const result = await startContest(code, actorId);
  if (!result.ok) {
    return withHeaders(
      NextResponse.json({ error: result.error }, { status: result.status }),
      guestId,
      isNew,
      req
    );
  }

  return withHeaders(
    NextResponse.json({ contest: toContestView(result.record, actorId) }),
    guestId,
    isNew,
    req
  );
}
