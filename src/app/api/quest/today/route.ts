import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { pickMeme } from "@/lib/memes";
import {
  getSketch,
  getTodayQuest,
  listCodeDrafts,
  listHints,
  listQuestMessages,
} from "@/lib/store";
import { getIstDateKey, toQuestView } from "@/lib/timer";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const quest = await getTodayQuest(user.id, getIstDateKey());
  const memes = {
    timer_start: pickMeme("timer_start"),
    hint_unlocked: pickMeme("hint_unlocked"),
    voice_unlocked: pickMeme("voice_unlocked"),
    accepted: pickMeme("accepted"),
    wrong_answer: pickMeme("wrong_answer"),
    early_bonus: pickMeme("early_bonus"),
    abandoned: pickMeme("abandoned"),
  };

  if (!quest) {
    return NextResponse.json({
      quest: null,
      drafts: [],
      sketch: null,
      hints: [],
      messages: [],
      memes,
    });
  }

  const [drafts, sketch, hints, messages] = await Promise.all([
    listCodeDrafts(quest.id),
    getSketch(quest.id),
    listHints(quest.id),
    listQuestMessages(quest.id),
  ]);

  return NextResponse.json({
    quest: toQuestView(quest),
    drafts,
    sketch,
    hints,
    messages,
    memes,
  });
}
