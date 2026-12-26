import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { buildSpaceDiscussPrompt, sarvamChat } from "@/lib/sarvam";
import {
  addSpaceAiExchange,
  addSpaceMessage,
  buildSpaceStatementText,
  getSpaceByCode,
  toSpaceView,
} from "@/lib/spaces";

const schema = z.object({
  mode: z.enum(["ai", "peer"]).default("ai"),
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  isVoice: z.boolean().optional(),
  voiceMode: z.boolean().optional(),
  problemKey: z.string().max(20).optional(),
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

  if (parsed.data.problemKey && parsed.data.problemKey !== space.problem.key) {
    return NextResponse.json({ error: "Problem changed. Refresh and try again." }, { status: 409 });
  }

  const ip = getClientIp(req);
  const expectedProblemKey = space.problem.key;
  const expectedStartedAt = space.startedAt;

  if (parsed.data.mode === "peer") {
    const peerLimit = checkDualRateLimit("space_peer", actorId, ip, 30, 60_000);
    if (!peerLimit.ok) {
      const retryAfter = Math.max(1, Math.ceil((peerLimit.resetAt - Date.now()) / 1000));
      const res = NextResponse.json(
        { error: "Too many messages. Wait a moment.", resetAt: peerLimit.resetAt },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
      if (isNew) attachGuestCookie(res, guestId, req);
      return res;
    }
    const message = await addSpaceMessage(
      space.code,
      {
        channel: "peer",
        userId: actorId,
        authorHandle: member.handle,
        role: "user",
        lang: parsed.data.chatLang,
        source: parsed.data.isVoice ? "voice" : "text",
        content: parsed.data.content,
      },
      expectedProblemKey,
      expectedStartedAt
    );
    if (!message) {
      return NextResponse.json({ error: "Round changed. Refresh and try again." }, { status: 409 });
    }
    const res = NextResponse.json({ message }, { status: 201 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const limit = checkDualRateLimit("space_ai", actorId, ip, 24, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many AI messages. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const isVoiceMode = Boolean(parsed.data.voiceMode);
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
      voiceMode: isVoiceMode,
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
      {
        model: "sarvam-105b-conversations",
        temperature: isVoiceMode ? 0.55 : 0.6,
        maxTokens: isVoiceMode ? 160 : 550,
        timeoutMs: isVoiceMode ? 14000 : 18000,
      }
    );

    const saved = await addSpaceAiExchange(
      space.code,
      {
        channel: "ai",
        userId: actorId,
        authorHandle: member.handle,
        role: "user",
        lang: parsed.data.chatLang,
        source: parsed.data.isVoice ? "voice" : "text",
        content: parsed.data.content,
      },
      {
        channel: "ai",
        userId: actorId,
        authorHandle: "Sarvam Dost",
        role: "assistant",
        lang: parsed.data.chatLang,
        source: isVoiceMode ? "voice" : "text",
        content: reply,
      },
      expectedProblemKey,
      expectedStartedAt
    );

    if (!saved) {
      return NextResponse.json({ error: "Round changed while replying." }, { status: 409 });
    }

    const res = NextResponse.json(saved, { status: 201 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Space discuss error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not reach Sarvam AI right now." }, { status: 502 });
  }
}
