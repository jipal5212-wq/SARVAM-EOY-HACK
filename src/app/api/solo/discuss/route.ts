import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildSpaceDiscussPrompt, sarvamChat } from "@/lib/sarvam";
import { addSoloMessage, buildSoloStatementText, getSoloSession, toSoloView } from "@/lib/solo";

const schema = z.object({
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  isVoice: z.boolean().optional(),
  voiceMode: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const limit = checkRateLimit(`solo_ai:${guestId}`, 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many AI messages. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const session = await getSoloSession(guestId);
  if (!session.problem) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  const view = toSoloView(session);
  if (!view.discussUnlocked) {
    return NextResponse.json(
      { error: "Discuss unlocks after 30 minutes (or toggle preview unlock)." },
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

  const userMessage = await addSoloMessage(guestId, {
    role: "user",
    lang: parsed.data.chatLang,
    source: parsed.data.isVoice ? "voice" : "text",
    content: parsed.data.content,
  });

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
      voiceMode: Boolean(parsed.data.voiceMode),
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
      { model: "sarvam-105b-conversations", temperature: 0.6 }
    );

    const assistantMessage = await addSoloMessage(guestId, {
      role: "assistant",
      lang: parsed.data.chatLang,
      source: "text",
      content: reply,
    });

    const res = NextResponse.json({ userMessage, assistantMessage }, { status: 201 });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  } catch {
    return NextResponse.json({ error: "Could not reach Sarvam AI right now." }, { status: 502 });
  }
}
