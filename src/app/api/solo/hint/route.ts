import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { buildSpaceHintPrompt, sarvamChat } from "@/lib/sarvam";
import {
  buildSoloStatementText,
  getSoloSession,
  saveSoloHint,
  SOLO_HINTS_UNLOCK_MINUTES,
  toSoloView,
  type SoloHint,
} from "@/lib/solo";
import {
  buildStatementFromContext,
  computeElapsedSeconds,
  soloContextSchema,
  toEditorialBriefOrNull,
} from "@/lib/solo-context";

const schema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
  currentCode: z.string().max(60000).optional(),
  problemKey: z.string().max(20).optional(),
  soloContext: soloContextSchema.optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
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
  const hintsUnlocked =
    (serverMatches && toSoloView(session).hintsUnlocked) ||
    Boolean(ctx?.gaveUp) ||
    Boolean(ctx?.demoUnlocked) ||
    (Boolean(activeStartedAt) && elapsedSeconds >= SOLO_HINTS_UNLOCK_MINUTES * 60);

  if (!hintsUnlocked) {
    return NextResponse.json(
      { error: "Hints unlock after 20 minutes (or unlock early)." },
      { status: 403 }
    );
  }

  if (serverMatches) {
    const existing = session.hints.find((h) => h.level === parsed.data.level);
    if (existing && (!existing.lang || existing.lang === parsed.data.chatLang)) {
      const res = NextResponse.json({ hint: existing, cached: true });
      if (isNew) attachGuestCookie(res, guestId, req);
      return res;
    }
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

  const systemPrompt = buildSpaceHintPrompt(
    {
      problemName: `${activeProblemKey} - ${activeProblemName}`,
      problemRating: activeProblemRating,
      tags: activeTags,
      pastedStatement: activeStatement,
      currentCode: parsed.data.currentCode ?? (serverMatches ? session.code : ""),
      elapsedMinutes,
      chatLang: parsed.data.chatLang,
      solved: false,
    },
    activeEditorial,
    parsed.data.level
  );

  try {
    const content = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Give me level ${parsed.data.level} hint for ${activeProblemKey}.`,
        },
      ],
      { model: "sarvam-105b-conversations", temperature: 0.45, maxTokens: 450 }
    );

    const fallbackHint: SoloHint = {
      id: crypto.randomUUID(),
      level: parsed.data.level,
      lang: parsed.data.chatLang,
      content,
      createdAt: new Date().toISOString(),
    };

    const saved = serverMatches
      ? await saveSoloHint(
          guestId,
          parsed.data.level,
          content,
          parsed.data.chatLang,
          activeProblemKey,
          activeStartedAt
        ).catch(() => null)
      : null;

    const res = NextResponse.json({ hint: saved ?? fallbackHint, cached: false });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Solo hint error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not generate hint right now." }, { status: 502 });
  }
}
