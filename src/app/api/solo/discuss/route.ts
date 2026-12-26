import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { buildSpaceDiscussPrompt, sarvamChat } from "@/lib/sarvam";
import {
  addSoloExchange,
  buildSoloStatementText,
  getSoloSession,
  SOLO_DISCUSS_UNLOCK_MINUTES,
  toSoloView,
  type SoloMessage,
} from "@/lib/solo";
import {
  buildStatementFromContext,
  computeElapsedSeconds,
  soloContextSchema,
  toEditorialBriefOrNull,
} from "@/lib/solo-context";

const schema = z.object({
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  isVoice: z.boolean().optional(),
  voiceMode: z.boolean().optional(),
  problemKey: z.string().max(20).optional(),
  soloContext: soloContextSchema.optional(),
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

  const session = await getSoloSession(guestId);
  const ctx = parsed.data.soloContext;
  const serverMatches =
    Boolean(session.problem) &&
    (!parsed.data.problemKey || session.problem?.key === parsed.data.problemKey);

  if (!serverMatches && !ctx) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  const activeProblemKey = serverMatches
    ? session.problem!.key
    : `${ctx!.problem.contestId}${ctx!.problem.index.toUpperCase()}`;
  const activeProblemName = serverMatches ? session.problem!.name : ctx!.problem.name;
  const activeProblemRating = serverMatches ? session.problem!.rating : ctx!.problem.rating;
  const activeTags = serverMatches ? session.problem!.tags : ctx!.problem.tags;
  const activeStatement = serverMatches
    ? buildSoloStatementText(session.problem!)
    : buildStatementFromContext(ctx!.problem);
  const activeEditorial = serverMatches
    ? (session.editorial ?? toEditorialBriefOrNull(ctx?.editorial))
    : toEditorialBriefOrNull(ctx?.editorial);
  const activeStartedAt = serverMatches ? session.startedAt : (ctx?.startedAt ?? null);
  const elapsedSeconds = serverMatches
    ? toSoloView(session).elapsedSeconds
    : computeElapsedSeconds(activeStartedAt);
  const elapsedMinutes = elapsedSeconds / 60;
  const activeGaveUp = serverMatches ? Boolean(session.gaveUp) : Boolean(ctx?.gaveUp);
  const discussUnlocked =
    (serverMatches && toSoloView(session).discussUnlocked) ||
    activeGaveUp ||
    Boolean(ctx?.demoUnlocked) ||
    (Boolean(activeStartedAt) && elapsedSeconds >= SOLO_DISCUSS_UNLOCK_MINUTES * 60);

  if (!discussUnlocked) {
    return NextResponse.json(
      { error: "Discuss unlocks after 30 minutes (or unlock early)." },
      { status: 403 }
    );
  }

  const isVoiceMode = Boolean(parsed.data.voiceMode);
  const history = serverMatches
    ? session.messages.slice(-10).map((m) => ({ role: m.role, content: m.content }))
    : (ctx?.history ?? []).slice(-10).map((m) => ({ role: m.role, content: m.content }));

  const systemPrompt = buildSpaceDiscussPrompt(
    {
      problemName: `${activeProblemKey} - ${activeProblemName}`,
      problemRating: activeProblemRating,
      tags: activeTags,
      pastedStatement: activeStatement,
      currentCode: parsed.data.currentCode ?? (serverMatches ? session.code : ""),
      elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: activeGaveUp,
      voiceMode: isVoiceMode,
      runSummary: ctx?.runSummary,
      visionNotes: ctx?.visionNotes,
      liveReview: ctx?.liveReview,
    },
    activeEditorial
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

    const now = new Date().toISOString();
    const fallbackUser: SoloMessage = {
      id: crypto.randomUUID(),
      role: "user",
      lang: parsed.data.chatLang,
      source: parsed.data.isVoice ? "voice" : "text",
      content: parsed.data.content.slice(0, 4000),
      createdAt: now,
    };
    const fallbackAssistant: SoloMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      lang: parsed.data.chatLang,
      source: isVoiceMode ? "voice" : "text",
      content: reply.slice(0, 4000),
      createdAt: now,
    };

    const saved = serverMatches
      ? await addSoloExchange(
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
          activeProblemKey,
          activeStartedAt
        ).catch(() => null)
      : null;

    const res = NextResponse.json(
      saved ?? { userMessage: fallbackUser, assistantMessage: fallbackAssistant },
      { status: 201 }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Solo discuss error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not reach Sarvam AI right now." }, { status: 502 });
  }
}
