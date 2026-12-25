import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildHintSystemPrompt, sarvamChat } from "@/lib/sarvam";
import { getQuestById, listHints, saveHint, updateQuest } from "@/lib/store";
import { HINTS_UNLOCK_MINUTES, toQuestView } from "@/lib/timer";

const hintSchema = z.object({
  questId: z.string().min(1),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  chatLang: z.enum(["hinglish", "hindi", "english"]).optional(),
  currentCode: z.string().max(40000).optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-hint:${user.id}`, 10, 60000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Hint rate limit reached. Try again shortly.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = hintSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid hint request." },
      { status: 400 }
    );
  }

  const quest = await getQuestById(parsed.data.questId);
  if (!quest || quest.user_id !== user.id) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  const view = toQuestView(quest);
  if (quest.status === "active" && view.elapsed_minutes < HINTS_UNLOCK_MINUTES) {
    return NextResponse.json(
      {
        error: `Hints unlock after ${HINTS_UNLOCK_MINUTES} minutes.`,
        secondsRemaining: view.seconds_to_hints,
      },
      { status: 403 }
    );
  }

  const existingHints = await listHints(quest.id);
  const cached = existingHints.find((h) => h.level === parsed.data.level);
  if (cached) {
    return NextResponse.json({ hint: cached, cached: true });
  }

  const chatLang = parsed.data.chatLang ?? user.chat_lang;
  const systemPrompt = buildHintSystemPrompt(
    {
      problemName: quest.problem_name,
      problemRating: quest.problem_rating,
      tags: quest.tags,
      pastedStatement: quest.pasted_statement,
      currentCode: parsed.data.currentCode ?? "",
      elapsedMinutes: view.elapsed_minutes,
      chatLang,
      solved: quest.status === "solved",
    },
    parsed.data.level
  );

  let content: string;
  try {
    content = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Please give me a level ${parsed.data.level} hint for ${quest.problem_name}.`,
        },
      ],
      { temperature: 0.5, maxTokens: 450 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI hint generation failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const saved = await saveHint({
    quest_id: quest.id,
    user_id: user.id,
    level: parsed.data.level,
    content,
  });

  const nextHintsCount = Math.max(quest.hints_used, existingHints.length + 1);
  await updateQuest(quest.id, { hints_used: nextHintsCount });

  return NextResponse.json({ hint: saved, cached: false });
}
