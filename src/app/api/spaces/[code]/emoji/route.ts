import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { addSpaceReaction, FUNNY_EMOJIS, getSpaceByCode, toSpaceView } from "@/lib/spaces";

const schema = z.object({
  emoji: z.enum(FUNNY_EMOJIS),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const existing = await getSpaceByCode(code);
  if (!existing) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  const member = existing.members.find((m) => m.userId === actorId);
  if (!member) {
    return NextResponse.json({ error: "Not a member of this space." }, { status: 403 });
  }

  const view = toSpaceView(existing, actorId);
  if (!view.timerRunning) {
    return NextResponse.json(
      { error: "Reactions can only be sent while the timer is running." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Only the approved emoji reactions are allowed." },
      { status: 400 }
    );
  }

  const limit = checkDualRateLimit("space_emoji", actorId, getClientIp(req), 15, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Slow down with reactions!", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const reaction = await addSpaceReaction(existing.code, {
    userId: actorId,
    handle: member.handle,
    emoji: parsed.data.emoji,
  });
  if (!reaction) {
    return NextResponse.json({ error: "Timer ended or space closed." }, { status: 400 });
  }

  const res = NextResponse.json({ reaction }, { status: 201 });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
