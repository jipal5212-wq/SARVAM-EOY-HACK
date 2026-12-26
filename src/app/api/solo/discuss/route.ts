import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { buildSpaceDiscussPrompt, sarvamChat } from "@/lib/sarvam";
import { addSoloExchange, buildSoloStatementText, getSoloSession, toSoloView } from "@/lib/solo";

const schema = z.object({
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  isVoice: z.boolean().optional(),
  voiceMode: z.boolean().optional(),
  problemKey: z.string().max(20).optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const limit = checkDualRateLimit("solo_ai", `guest:${guestId}`, getClientIp(req), 24, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many AI messages. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const session = await getSoloSession(guestId);
  if (!session.problem) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  const view = toSoloView(session);
  if (!view.discussUnlocked) {
    return NextResponse.json(
      { error: "Discuss unlocks after 30 minutes (or unlock early)." },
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
    return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  }

  if (parsed.data.problemKey && parsed.data.problemKey !== session.problem.key) {
    return NextResponse.json({ error: "Problem changed. Refresh and try again." }, { status: 409 });
  }

  const isVoiceMode = Boolean(parsed.data.voiceMode);
  const expectedProblemKey = session.problem.key;
  const expectedStartedAt = session.startedAt;
  const history = session.messages.slice(-10).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const systemPrompt = buildSpaceDiscussPrompt(
    {
      problemName: `${session.problem.key} - ${session.problem.name}`,
      problemRating: session.problem.rating,
      tags: session.problem.tags,
      pastedStatement: buildSoloStatementText(session.problem),
      currentCode: parsed.data.currentCode ?? session.code,
      elapsedMinutes: view.elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: Boolean(session.gaveUp),
      voiceMode: isVoiceMode,
    },
    session.editorial
  );

  try {
    const reply = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: parsed.data.content },
      ],
      {
        model: "sarvam-105b-conversations",
        temperature: isVoiceMode ? 0.55 : 0.6,
        maxTokens: isVoiceMode ? 160 : 550,
        timeoutMs: isVoiceMode ? 14000 : 18000,
      }
    );

    const saved = await addSoloExchange(
      guestId,
      {
        role: "user",
        lang: parsed.data.chatLang,
        source: parsed.data.isVoice ? "voice" : "text",
        content: parsed.data.content,
      },
      {
        role: "assistant",
        lang: parsed.data.chatLang,
        source: isVoiceMode ? "voice" : "text",
        content: reply,
      },
      expectedProblemKey,
      expectedStartedAt
    );

    if (!saved) {
      return NextResponse.json({ error: "Problem changed while replying." }, { status: 409 });
    }

    const res = NextResponse.json(saved, { status: 201 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Solo discuss error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not reach Sarvam AI right now." }, { status: 502 });
  }
}
