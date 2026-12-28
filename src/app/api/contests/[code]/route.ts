import { NextRequest, NextResponse } from "next/server";
import { getContestByCode, toContestView, touchContestHostSeen } from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

function withHeaders(res: NextResponse, guestId: string, isNew: boolean, req: NextRequest): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_get", actorId, getClientIp(req), 120, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  const { code } = await context.params;
  const isBackground = req.nextUrl.searchParams.get("bg") === "1";
  const record = isBackground
    ? await getContestByCode(code)
    : await touchContestHostSeen(code, actorId);
  if (!record) {
    return withHeaders(
      NextResponse.json({ error: "Contest closed or expired." }, { status: 404 }),
      guestId,
      isNew,
      req
    );
  }

  const revParam = req.nextUrl.searchParams.get("rev");
  if (revParam !== null && /^\d+$/.test(revParam)) {
    const clientRev = Number(revParam);
    if (Number.isSafeInteger(clientRev) && clientRev === record.revision) {
      return withHeaders(
        NextResponse.json({ unchanged: true, revision: record.revision }),
        guestId,
        isNew,
        req
      );
    }
  }

  return withHeaders(
    NextResponse.json({ contest: toContestView(record, actorId) }),
    guestId,
    isNew,
    req
  );
}
