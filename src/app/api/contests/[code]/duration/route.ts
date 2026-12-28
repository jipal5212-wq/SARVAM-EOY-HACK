import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  MAX_CONTEST_DURATION_MINUTES,
  MIN_CONTEST_DURATION_MINUTES,
  toContestView,
  updateContestDuration,
} from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

const durationSchema = z.object({
  durationMinutes: z
    .number()
    .int()
    .min(MIN_CONTEST_DURATION_MINUTES)
    .max(MAX_CONTEST_DURATION_MINUTES),
});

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
  const limit = checkDualRateLimit("contest_duration", actorId, getClientIp(req), 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many updates. Wait a moment and try again." },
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

  const parsed = durationSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json(
        {
          error: `Duration must be between ${MIN_CONTEST_DURATION_MINUTES} and ${MAX_CONTEST_DURATION_MINUTES} minutes.`,
        },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }

  const { code } = await context.params;
  const result = await updateContestDuration(code, actorId, parsed.data.durationMinutes);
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
