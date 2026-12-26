import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { buildSpaceHintPrompt, sarvamChat } from "@/lib/sarvam";
import { buildSoloStatementText, getSoloSession, saveSoloHint, toSoloView } from "@/lib/solo";

const schema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  problemKey: z.string().max(20).optional(),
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
      { error: "Hints unlock after 20 minutes (or unlock early)." },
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

  if (parsed.data.problemKey && parsed.data.problemKey !== session.problem.key) {
    return NextResponse.json({ error: "Problem changed. Refresh and try again." }, { status: 409 });
  }

  const existing = session.hints.find((h) => h.level === parsed.data.level);
  if (existing && (!existing.lang || existing.lang === parsed.data.chatLang)) {
    const res = NextResponse.json({ hint: existing, cached: true });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const limit = checkDualRateLimit("solo_hint", `guest:${guestId}`, getClientIp(req), 12, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Hint rate limit reached. Try again shortly.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const expectedProblemKey = session.problem.key;
  const expectedStartedAt = session.startedAt;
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
          content: `Give me level ${parsed.data.level} hint for ${session.problem.key}.`,
        },
      ],
      { model: "sarvam-105b-conversations", temperature: 0.45, maxTokens: 450 }
    );

    const saved = await saveSoloHint(
      guestId,
      parsed.data.level,
      content,
      parsed.data.chatLang,
      expectedProblemKey,
      expectedStartedAt
    );
    if (!saved) {
      return NextResponse.json({ error: "Problem changed while generating hint." }, { status: 409 });
    }
    const res = NextResponse.json({ hint: saved, cached: false });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Solo hint error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not generate hint right now." }, { status: 502 });
  }
}
