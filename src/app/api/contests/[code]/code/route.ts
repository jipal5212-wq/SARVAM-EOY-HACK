import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveContestDraft } from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

const codeSchema = z.object({
  problemKey: z.string().trim().min(1).max(30),
  code: z.string().max(60000),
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
  const limit = checkDualRateLimit("contest_code", actorId, getClientIp(req), 60, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many save requests. Wait a moment and try again." },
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

  const parsed = codeSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json({ error: "Provide a valid problemKey and code (max 60000 chars)." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const { code } = await context.params;
  const result = await saveContestDraft(code, actorId, parsed.data.problemKey, parsed.data.code);
  if (!result.ok) {
    return withHeaders(
      NextResponse.json({ error: result.error }, { status: result.status }),
      guestId,
      isNew,
      req
    );
  }

  return withHeaders(
    NextResponse.json({ saved: true, updatedAt: result.updatedAt }),
    guestId,
    isNew,
    req
  );
}
