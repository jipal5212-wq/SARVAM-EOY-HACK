import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildAiDostSystemPrompt, sarvamChat, type SarvamChatMessage } from "@/lib/sarvam";
import { createMessage, getQuestById, listQuestMessages } from "@/lib/store";
import { VOICE_UNLOCK_MINUTES, toQuestView } from "@/lib/timer";

const chatSchema = z.object({
  questId: z.string().min(1),
  content: z.string().trim().min(1).max(4000),
  chatLang: z.enum(["hinglish", "hindi", "english"]),
  currentCode: z.string().max(40000).optional(),
  isVoice: z.boolean().optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-chat:${user.id}`, 20, 60000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "AI Dost rate limit reached. Take a quick breather.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat request." },
      { status: 400 }
    );
  }

  const quest = await getQuestById(parsed.data.questId);
  if (!quest || quest.user_id !== user.id) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  const view = toQuestView(quest);
  if (quest.status === "active" && view.elapsed_minutes < VOICE_UNLOCK_MINUTES) {
    return NextResponse.json(
      {
        error: `AI Dost unlocks after ${VOICE_UNLOCK_MINUTES} minutes or after solving.`,
        secondsRemaining: view.seconds_to_voice,
      },
      { status: 403 }
    );
  }

  const history = await listQuestMessages(quest.id);
  const recentHistory: SarvamChatMessage[] = history.slice(-12).map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));

  const systemPrompt = buildAiDostSystemPrompt({
    problemName: quest.problem_name,
    problemRating: quest.problem_rating,
    tags: quest.tags,
    pastedStatement: quest.pasted_statement,
    currentCode: parsed.data.currentCode ?? "",
    elapsedMinutes: view.elapsed_minutes,
    chatLang: parsed.data.chatLang,
    solved: quest.status === "solved",
  });

  let reply: string;
  try {
    reply = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        ...recentHistory,
        { role: "user", content: parsed.data.content },
      ],
      { temperature: 0.65, maxTokens: 550 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI Dost failed to reply.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const userMessage = await createMessage({
    quest_id: quest.id,
    user_id: user.id,
    role: "user",
    lang: parsed.data.chatLang,
    content: parsed.data.content,
    source: parsed.data.isVoice ? "voice" : "text",
  });

  const assistantMessage = await createMessage({
    quest_id: quest.id,
    user_id: user.id,
    role: "assistant",
    lang: parsed.data.chatLang,
    content: reply,
    source: "text",
  });

  return NextResponse.json({ userMessage, assistantMessage });
}
