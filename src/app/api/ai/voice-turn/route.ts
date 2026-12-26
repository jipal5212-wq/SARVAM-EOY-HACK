import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import {
  buildSpaceDiscussPrompt,
  chatLangToSarvamCode,
  defaultTtsSpeakerForLang,
  getVoiceStyleFewShot,
  sarvamChatStream,
  sarvamTts,
} from "@/lib/sarvam";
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
import {
  addSpaceAiExchange,
  buildSpaceStatementText,
  getSpaceByCode,
  toSpaceView,
} from "@/lib/spaces";
import { extractReadySentence, toSpeakableText } from "@/lib/voice-text";
import {
  detectVoiceTool,
  executeVoiceTool,
  getVoiceToolLabel,
} from "@/lib/voice-tools";

export const maxDuration = 60;

const schema = z.object({
  mode: z.enum(["solo", "space"]).default("solo"),
  spaceCode: z.string().max(12).optional(),
  content: z.string().trim().min(1).max(3000),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("english"),
  currentCode: z.string().max(60000).optional(),
  problemKey: z.string().max(20).optional(),
  soloContext: soloContextSchema.optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const ip = getClientIp(req);

  const rl = checkDualRateLimit("voice_turn", `guest:${guestId}`, ip, 24, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many voice turns. Wait a moment.", resetAt: rl.resetAt },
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
    return NextResponse.json({ error: "Invalid voice request." }, { status: 400 });
  }

  const d = parsed.data;
  let systemPrompt = "";
  let history: Array<{ role: "user" | "assistant"; content: string }> = [];
  let persistKind:
    | { kind: "solo"; serverMatches: boolean; problemKey: string; startedAt: string | null }
    | {
        kind: "space";
        spaceCode: string;
        actorId: string;
        handle: string;
        problemKey: string;
        startedAt: string | null;
      };
  let toolContext: {
    problemName: string;
    problemRating: number;
    pastedStatement: string;
    currentCode: string;
    solved: boolean;
    editorial: Parameters<typeof executeVoiceTool>[0]["editorial"];
    runSummary?: string;
    visionNotes?: string;
  };

  if (d.mode === "space") {
    if (!d.spaceCode) {
      return NextResponse.json({ error: "Missing space code." }, { status: 400 });
    }
    const { actorId } = await resolveSpaceActor(req);
    const space = await getSpaceByCode(d.spaceCode);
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
    history = space.messages
      .filter((m) => m.channel === "ai" && m.userId === actorId)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));
    systemPrompt = buildSpaceDiscussPrompt(
      {
        problemName: `${space.problem.key} - ${space.problem.name}`,
        problemRating: space.problem.rating,
        tags: space.problem.tags,
        pastedStatement: buildSpaceStatementText(space.problem),
        currentCode: d.currentCode ?? member.code,
        elapsedMinutes: view.elapsedMinutes,
        chatLang: d.chatLang,
        solved: view.timerEnded,
        voiceMode: true,
      },
      space.editorial
    );
    toolContext = {
      problemName: `${space.problem.key} - ${space.problem.name}`,
      problemRating: space.problem.rating,
      pastedStatement: buildSpaceStatementText(space.problem),
      currentCode: d.currentCode ?? member.code,
      solved: view.timerEnded,
      editorial: space.editorial,
    };
    persistKind = {
      kind: "space",
      spaceCode: space.code,
      actorId,
      handle: member.handle,
      problemKey: space.problem.key,
      startedAt: space.startedAt,
    };
  } else {
    const session = await getSoloSession(guestId);
    const ctx = d.soloContext;
    const serverMatches =
      Boolean(session.problem) && (!d.problemKey || session.problem?.key === d.problemKey);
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

    history = serverMatches
      ? session.messages.slice(-10).map((m) => ({ role: m.role, content: m.content }))
      : (ctx?.history ?? []).slice(-10).map((m) => ({ role: m.role, content: m.content }));
    systemPrompt = buildSpaceDiscussPrompt(
      {
        problemName: `${activeProblemKey} - ${activeProblemName}`,
        problemRating: activeProblemRating,
        tags: activeTags,
        pastedStatement: activeStatement,
        currentCode: d.currentCode ?? (serverMatches ? session.code : ""),
        elapsedMinutes: elapsedSeconds / 60,
        chatLang: d.chatLang,
        solved: activeGaveUp,
        voiceMode: true,
        runSummary: ctx?.runSummary,
        visionNotes: ctx?.visionNotes,
        liveReview: ctx?.liveReview,
      },
      activeEditorial
    );
    toolContext = {
      problemName: `${activeProblemKey} - ${activeProblemName}`,
      problemRating: activeProblemRating,
      pastedStatement: activeStatement,
      currentCode: d.currentCode ?? (serverMatches ? session.code : ""),
      solved: activeGaveUp,
      editorial: activeEditorial,
      runSummary: ctx?.runSummary,
      visionNotes: ctx?.visionNotes,
    };
    persistKind = {
      kind: "solo",
      serverMatches,
      problemKey: activeProblemKey,
      startedAt: activeStartedAt,
    };
  }

  const languageCode = chatLangToSarvamCode(d.chatLang);
  const speaker = defaultTtsSpeakerForLang(languageCode);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          return;
        }
      };

      let fullText = "";
      let sentenceBuf = "";
      let nextAudioIdx = 0;
      const ttsChain: Array<Promise<void>> = [];
      let prevSend: Promise<void> = Promise.resolve();

      const scheduleSentence = (rawSentence: string) => {
        const speakable = toSpeakableText(rawSentence);
        if (!speakable || speakable.length < 2) return;
        const idx = nextAudioIdx;
        nextAudioIdx += 1;
        const synthPromise = sarvamTts(speakable, languageCode, speaker).catch((err) => {
          console.error("Voice-turn TTS chunk error:", err instanceof Error ? err.message : err);
          return null;
        });
        const chained = prevSend.then(async () => {
          if (req.signal.aborted) return;
          const audio = await synthPromise;
          if (!audio || req.signal.aborted) return;
          send({
            type: "audio",
            index: idx,
            text: rawSentence,
            audioBase64: audio.audioBase64,
            mimeType: audio.mimeType,
          });
        });
        prevSend = chained;
        ttsChain.push(chained);
      };

      try {
        const matchedTool = detectVoiceTool(d.content);
        let spokenForDone = "";
        let executedToolName: string | null = null;

        if (matchedTool) {
          executedToolName = matchedTool;
          send({ type: "tool", name: matchedTool, label: getVoiceToolLabel(matchedTool) });
          const toolRes = await executeVoiceTool({
            tool: matchedTool,
            problemName: toolContext.problemName,
            problemRating: toolContext.problemRating,
            pastedStatement: toolContext.pastedStatement,
            currentCode: toolContext.currentCode,
            chatLang: d.chatLang,
            solved: toolContext.solved,
            editorial: toolContext.editorial,
            runSummary: toolContext.runSummary,
            visionNotes: toolContext.visionNotes,
          });
          if (req.signal.aborted) {
            controller.close();
            return;
          }
          spokenForDone = toolRes.spokenText;
          fullText = toolRes.chatMarkdown;
          send({ type: "delta", text: toolRes.spokenText });

          let rest = toolRes.spokenText;
          let ready = extractReadySentence(rest);
          while (ready) {
            scheduleSentence(ready.sentence);
            rest = ready.rest;
            ready = extractReadySentence(rest);
          }
          if (rest.trim()) {
            scheduleSentence(rest.trim());
          }
        } else {
          for await (const delta of sarvamChatStream(
            [
              { role: "system", content: systemPrompt },
              ...getVoiceStyleFewShot(d.chatLang),
              ...history.map((h) => ({
                role: h.role,
                content: h.content.slice(0, 2000),
              })),
              { role: "user", content: d.content },
            ],
            {
              model: "sarvam-105b-conversations",
              temperature: 0.74,
              maxTokens: 185,
              timeoutMs: 18000,
            }
          )) {
            if (req.signal.aborted) break;
            fullText += delta;
            sentenceBuf += delta;
            send({ type: "delta", text: delta });

            let ready = extractReadySentence(sentenceBuf);
            while (ready) {
              scheduleSentence(ready.sentence);
              sentenceBuf = ready.rest;
              ready = extractReadySentence(sentenceBuf);
            }
          }

          if (!req.signal.aborted && sentenceBuf.trim()) {
            scheduleSentence(sentenceBuf.trim());
            sentenceBuf = "";
          }
        }

        await Promise.all(ttsChain);

        if (req.signal.aborted) {
          controller.close();
          return;
        }

        const finalReply = fullText.trim();
        if (!finalReply) {
          send({ type: "error", error: "Codi returned an empty reply." });
          controller.close();
          return;
        }

        const now = new Date().toISOString();
        let userMessage: SoloMessage = {
          id: crypto.randomUUID(),
          role: "user",
          lang: d.chatLang,
          source: "voice",
          content: d.content.slice(0, 4000),
          createdAt: now,
        };
        let assistantMessage: SoloMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          lang: d.chatLang,
          source: "voice",
          content: finalReply.slice(0, 12000),
          createdAt: now,
        };

        if (persistKind.kind === "space") {
          const saved = await addSpaceAiExchange(
            persistKind.spaceCode,
            {
              channel: "ai",
              userId: persistKind.actorId,
              authorHandle: persistKind.handle,
              role: "user",
              lang: d.chatLang,
              source: "voice",
              content: d.content,
            },
            {
              channel: "ai",
              userId: persistKind.actorId,
              authorHandle: "Codi",
              role: "assistant",
              lang: d.chatLang,
              source: "voice",
              content: finalReply,
            },
            persistKind.problemKey,
            persistKind.startedAt
          ).catch(() => null);
          if (saved) {
            userMessage = saved.userMessage;
            assistantMessage = saved.assistantMessage;
          }
        } else if (persistKind.serverMatches) {
          const saved = await addSoloExchange(
            guestId,
            {
              role: "user",
              lang: d.chatLang,
              source: "voice",
              content: d.content,
            },
            {
              role: "assistant",
              lang: d.chatLang,
              source: "voice",
              content: finalReply,
            },
            persistKind.problemKey,
            persistKind.startedAt
          ).catch(() => null);
          if (saved) {
            userMessage = saved.userMessage;
            assistantMessage = saved.assistantMessage;
          }
        }

        send({
          type: "done",
          tool: executedToolName,
          spokenText: spokenForDone || undefined,
          userMessage,
          assistantMessage,
        });
      } catch (err) {
        console.error("Voice-turn stream error:", err instanceof Error ? err.message : err);
        send({ type: "error", error: "Could not complete voice turn right now." });
      } finally {
        try {
          controller.close();
        } catch {
          return;
        }
      }
    },
  });

  const res = new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
