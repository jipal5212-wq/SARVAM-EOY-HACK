import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractContestCode, joinContest, toContestView } from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

const joinSchema = z.object({
  code: z.string().trim().min(1).max(300),
  displayName: z.string().trim().min(1).max(32),
});

function withHeaders(res: NextResponse, guestId: string, isNew: boolean, req: NextRequest): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function POST(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_join", actorId, getClientIp(req), 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many join attempts. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return withHeaders(
      NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json({ error: "Enter a contest code and display name." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const code = extractContestCode(parsed.data.code);
  if (!code) {
    return withHeaders(
      NextResponse.json(
        { error: "Enter a valid 6-character contest code or invite URL." },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }

  const result = await joinContest({
    code,
    userId: actorId,
    displayName: parsed.data.displayName,
  });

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
