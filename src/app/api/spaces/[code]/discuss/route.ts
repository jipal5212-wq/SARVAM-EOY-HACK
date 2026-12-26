import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildSpaceDiscussPrompt, sarvamChat } from "@/lib/sarvam";
import { addSpaceMessage, buildSpaceStatementText, getSpaceByCode, toSpaceView } from "@/lib/spaces";

const schema = z.object({
  mode: z.enum(["ai", "peer"]).default("ai"),
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  isVoice: z.boolean().optional(),
  voiceMode: z.boolean().optional(),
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
  if (!view.discussUnlocked) {
    return NextResponse.json(
      { error: "Discuss unlocks 30 minutes after start (or when the timer ends)." },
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

  if (parsed.data.mode === "peer") {
    const peerLimit = checkRateLimit(`space_peer:${actorId}`, 30, 60_000);
    if (!peerLimit.ok) {
      const retryAfter = Math.max(1, Math.ceil((peerLimit.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        { error: "Too many messages. Wait a moment.", resetAt: peerLimit.resetAt },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }
    const message = await addSpaceMessage(space.code, {
      channel: "peer",
      userId: actorId,
      authorHandle: member.handle,
      role: "user",
      lang: parsed.data.chatLang,
      source: parsed.data.isVoice ? "voice" : "text",
      content: parsed.data.content,
    });
    const res = NextResponse.json({ message }, { status: 201 });
    if (isNew) attachGuestCookie(res, guestId);
    return res;
  }

  const limit = checkRateLimit(`space_ai:${actorId}`, 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many AI messages. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const userMessage = await addSpaceMessage(space.code, {
    channel: "ai",
    userId: actorId,
    authorHandle: member.handle,
    role: "user",
    lang: parsed.data.chatLang,
    source: parsed.data.isVoice ? "voice" : "text",
    content: parsed.data.content,
  });

  const history = space.messages
    .filter((m) => m.channel === "ai" && m.userId === actorId)
    .slice(-10)
    .map((m) => ({
      role: m.role,
      content: m.content,
    }));

  const systemPrompt = buildSpaceDiscussPrompt(
    {
      problemName: `${space.problem.key} - ${space.problem.name}`,
      problemRating: space.problem.rating,
      tags: space.problem.tags,
      pastedStatement: buildSpaceStatementText(space.problem),
      currentCode: parsed.data.currentCode ?? member.code,
      elapsedMinutes: view.elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: view.timerEnded,
      voiceMode: Boolean(parsed.data.voiceMode),
    },
    space.editorial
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

    const assistantMessage = await addSpaceMessage(space.code, {
      channel: "ai",
      userId: actorId,
      authorHandle: "Sarvam Dost",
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
