import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { pickMeme } from "@/lib/memes";
import { getQuestById, updateQuest } from "@/lib/store";
import { getElapsedMinutes, toQuestView } from "@/lib/timer";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const quest = await getQuestById(id);
  if (!quest || quest.user_id !== user.id) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  if (quest.status !== "active") {
    return NextResponse.json({
      quest: toQuestView(quest),
      meme: pickMeme(quest.status === "solved" ? "accepted" : "abandoned"),
    });
  }

  const endedAt = new Date().toISOString();
  const updated = await updateQuest(quest.id, {
    status: "abandoned",
    ended_at: endedAt,
    solve_minutes: getElapsedMinutes(quest.started_at, endedAt),
  });

  if (!updated) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  return NextResponse.json({
    quest: toQuestView(updated),
    meme: pickMeme("abandoned"),
  });
}
