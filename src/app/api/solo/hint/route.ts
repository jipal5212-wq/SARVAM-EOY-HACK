import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildSpaceHintPrompt, sarvamChat } from "@/lib/sarvam";
import { buildSoloStatementText, getSoloSession, saveSoloHint, toSoloView } from "@/lib/solo";

const schema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const session = await getSoloSession(guestId);
  if (!session.problem) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  const view = toSoloView(session);
  if (!view.hintsUnlocked) {
    return NextResponse.json(
      { error: "Hints unlock after 20 minutes (or toggle preview unlock)." },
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

  const cached = session.hints.find((h) => h.level === parsed.data.level);
  if (cached) {
    const res = NextResponse.json({ hint: cached, cached: true });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  }

  const limit = checkRateLimit(`solo_hint:${guestId}`, 10, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Hint rate limit reached. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const systemPrompt = buildSpaceHintPrompt(
    {
      problemName: `${session.problem.key} - ${session.problem.name}`,
      problemRating: session.problem.rating,
      tags: session.problem.tags,
      pastedStatement: buildSoloStatementText(session.problem),
      currentCode: parsed.data.currentCode ?? session.code,
      elapsedMinutes: view.elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: false,
    },
    session.editorial,
    parsed.data.level
  );

  try {
    const content = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Give me hint level ${parsed.data.level} for ${session.problem.key}.`,
        },
      ],
      { model: "sarvam-105b-conversations", temperature: 0.5 }
    );
    const saved = await saveSoloHint(guestId, parsed.data.level, content);
    const res = NextResponse.json({ hint: saved, cached: false });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  } catch {
    return NextResponse.json({ error: "Could not reach Sarvam AI for a hint." }, { status: 502 });
  }
}
