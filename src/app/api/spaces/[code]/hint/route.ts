import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildSpaceHintPrompt, sarvamChat } from "@/lib/sarvam";
import { buildSpaceStatementText, getSpaceByCode, saveSpaceHint, toSpaceView } from "@/lib/spaces";

const schema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const space = await getSpaceByCode(code);
  if (!space) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  const member = space.members.find((m) => m.userId === actorId);
  if (!member) {
    return NextResponse.json({ error: "Not a member of this space." }, { status: 403 });
  }
  if (!space.problem) {
    return NextResponse.json({ error: "Load a problem first." }, { status: 400 });
  }

  const view = toSpaceView(space, actorId);
  if (!view.hintsUnlocked) {
    return NextResponse.json(
      { error: "Hints unlock 20 minutes after the timer starts (or when the timer ends)." },
      { status: 403 }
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
    return NextResponse.json({ error: "Choose hint level 1, 2, or 3." }, { status: 400 });
  }

  const existingHint = space.hints.find(
    (h) => h.userId === actorId && h.level === parsed.data.level
  );
  if (existingHint) {
    const res = NextResponse.json({ hint: existingHint, cached: true });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  }

  const limit = checkRateLimit(`space_hint:${actorId}`, 10, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Hint rate limit reached. Try again shortly.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const systemPrompt = buildSpaceHintPrompt(
    {
      problemName: `${space.problem.key} - ${space.problem.name}`,
      problemRating: space.problem.rating,
      tags: space.problem.tags,
      pastedStatement: buildSpaceStatementText(space.problem),
      currentCode: parsed.data.currentCode ?? member.code,
      elapsedMinutes: view.elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: false,
    },
    space.editorial,
    parsed.data.level
  );

  try {
    const content = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Give me level ${parsed.data.level} hint for ${space.problem.key}.`,
        },
      ],
      { model: "sarvam-105b-conversations", temperature: 0.5 }
    );

    const saved = await saveSpaceHint(space.code, {
      userId: actorId,
      level: parsed.data.level,
      content,
    });
    const res = NextResponse.json({ hint: saved, cached: false });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  } catch {
    return NextResponse.json({ error: "Could not generate hint right now." }, { status: 502 });
  }
}
