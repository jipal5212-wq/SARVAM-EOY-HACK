import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkAcceptedSubmission } from "@/lib/codeforces";
import { pickMeme } from "@/lib/memes";
import { getQuestById, updateQuest, updateUser } from "@/lib/store";
import {
  getElapsedMinutes,
  getIstDateKey,
  getPreviousIstDateKey,
  isEarlyBonus,
  toQuestView,
} from "@/lib/timer";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!user.cf_handle) {
    return NextResponse.json(
      { error: "Codeforces handle is not connected." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const quest = await getQuestById(id);
  if (!quest || quest.user_id !== user.id) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  if (quest.status === "solved") {
    return NextResponse.json({
      verdict: "AC",
      meme: pickMeme(quest.bonus_badge ? "early_bonus" : "accepted"),
      quest: toQuestView(quest),
    });
  }

  const sinceEpochSec = Math.floor(Date.parse(quest.started_at) / 1000);
  let check;
  try {
    check = await checkAcceptedSubmission(
      user.cf_handle,
      quest.contest_id,
      quest.problem_index,
      sinceEpochSec
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not reach Codeforces.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  if (check.verdict === "AC") {
    const nowIso = new Date().toISOString();
    const solveMinutes = getElapsedMinutes(quest.started_at, nowIso);
    const bonus = isEarlyBonus(solveMinutes);

    const updatedQuest = await updateQuest(quest.id, {
      status: "solved",
      ended_at: nowIso,
      last_verdict: "AC",
      submission_id: check.submissionId ?? null,
      solve_minutes: solveMinutes,
      bonus_badge: bonus,
    });

    const today = getIstDateKey();
    const yesterday = getPreviousIstDateKey(today);
    const nextStreak =
      user.last_solved_day === today
        ? user.streak_current
        : user.last_solved_day === yesterday
          ? user.streak_current + 1
          : 1;
    const nextBest = Math.max(user.streak_best, nextStreak);
    const nextSolved = user.total_solved + 1;

    await updateUser(user.id, {
      streak_current: nextStreak,
      streak_best: nextBest,
      last_solved_day: today,
      total_solved: nextSolved,
    });

    return NextResponse.json({
      verdict: "AC",
      meme: pickMeme(bonus ? "early_bonus" : "accepted"),
      quest: toQuestView(updatedQuest ?? quest),
    });
  }

  if (check.verdict === "NONE") {
    return NextResponse.json({
      verdict: "NONE",
      meme: null,
      quest: toQuestView(quest),
    });
  }

  const updatedQuest = await updateQuest(quest.id, {
    last_verdict: check.verdict,
    submission_id: check.submissionId ?? quest.submission_id,
  });

  return NextResponse.json({
    verdict: check.verdict,
    meme: pickMeme("wrong_answer"),
    quest: toQuestView(updatedQuest ?? quest),
  });
}
