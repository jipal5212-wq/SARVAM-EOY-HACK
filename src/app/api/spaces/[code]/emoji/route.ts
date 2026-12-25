import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { addSpaceReaction, FUNNY_EMOJIS, getSpaceByCode, toSpaceView } from "@/lib/spaces";

const schema = z.object({
  emoji: z.enum(FUNNY_EMOJIS),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkRateLimit(`space_emoji:${actorId}`, 15, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Slow down with the emojis!", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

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
      { error: "Funny emojis can only be sent while the timer is running." },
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
      { error: "Only the approved funny emojis are allowed." },
      { status: 400 }
    );
  }

  const reaction = await addSpaceReaction(existing.code, {
    userId: actorId,
    handle: member.handle,
    emoji: parsed.data.emoji,
  });

  const res = NextResponse.json({ reaction }, { status: 201 });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
