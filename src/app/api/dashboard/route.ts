import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getUserRatingHistory } from "@/lib/codeforces";
import { pickMeme } from "@/lib/memes";
import { getTodayQuest, listQuestsByUser } from "@/lib/store";
import {
  IST_OFFSET_MS,
  getIstDateKey,
  getPreviousIstDateKey,
  toQuestView,
} from "@/lib/timer";
import type { HeatmapDay, QuestRecord, TopicStat, WeeklyReportCard } from "@/lib/types";

function buildLastNDays(days: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  const todayIstMs = now.getTime() + IST_OFFSET_MS;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(todayIstMs - i * 24 * 60 * 60 * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    keys.push(`${y}-${m}-${day}`);
  }
  return keys;
}

function computeWeakTopics(quests: QuestRecord[]): TopicStat[] {
  const map = new Map<
    string,
    { attempts: number; solved: number; minutesSum: number; minutesCount: number; hintsSum: number }
  >();

  for (const q of quests) {
    const isVisible = q.status !== "active" || toQuestView(q).tags_visible;
    if (!isVisible) continue;
    for (const tag of q.tags) {
      const entry = map.get(tag) ?? {
        attempts: 0,
        solved: 0,
        minutesSum: 0,
        minutesCount: 0,
        hintsSum: 0,
      };
      entry.attempts += 1;
      entry.hintsSum += q.hints_used;
      if (q.status === "solved") {
        entry.solved += 1;
        if (typeof q.solve_minutes === "number") {
          entry.minutesSum += q.solve_minutes;
          entry.minutesCount += 1;
        }
      }
      map.set(tag, entry);
    }
  }

  const stats: TopicStat[] = [];
  for (const [tag, entry] of map.entries()) {
    const avgMinutes =
      entry.minutesCount > 0
        ? Math.round((entry.minutesSum / entry.minutesCount) * 10) / 10
        : null;
    const avgHints = Math.round((entry.hintsSum / entry.attempts) * 10) / 10;
    const unsolvedRate = (entry.attempts - entry.solved) / entry.attempts;
    const slowFactor = avgMinutes ? Math.min(1, avgMinutes / 60) : 0.6;
    const hintFactor = Math.min(1, avgHints / 3);
    const weaknessScore = Math.round((unsolvedRate * 50 + hintFactor * 30 + slowFactor * 20) * 10) / 10;
    stats.push({
      tag,
      attempts: entry.attempts,
      solved: entry.solved,
      avgMinutes,
      avgHints,
      weaknessScore,
    });
  }

  return stats.sort((a, b) => b.weaknessScore - a.weaknessScore).slice(0, 8);
}

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = getIstDateKey();
  const yesterday = getPreviousIstDateKey(today);

  const [quests, todayQuestRecord, ratingHistory] = await Promise.all([
    listQuestsByUser(user.id),
    getTodayQuest(user.id, today),
    user.cf_handle ? getUserRatingHistory(user.cf_handle).catch(() => []) : Promise.resolve([]),
  ]);

  const solvedQuests = quests.filter((q) => q.status === "solved");
  const solvedMinutesList = solvedQuests
    .map((q) => q.solve_minutes)
    .filter((m): m is number => typeof m === "number" && Number.isFinite(m));
  const avgSolveMinutes =
    solvedMinutesList.length > 0
      ? Math.round(
          (solvedMinutesList.reduce((acc, v) => acc + v, 0) / solvedMinutesList.length) * 10
        ) / 10
      : null;
  const totalHintsUsed = quests.reduce((acc, q) => acc + q.hints_used, 0);
  const bonusBadges = solvedQuests.filter((q) => q.bonus_badge).length;

  const activeStreak =
    user.last_solved_day === today || user.last_solved_day === yesterday
      ? user.streak_current
      : 0;
  const streakLost = user.streak_current > 0 && activeStreak === 0;

  const last90 = buildLastNDays(90);
  const dayStats = new Map<string, { count: number; solved: boolean }>();
  for (const q of quests) {
    const prev = dayStats.get(q.day_key) ?? { count: 0, solved: false };
    prev.count += 1;
    if (q.status === "solved") prev.solved = true;
    dayStats.set(q.day_key, prev);
  }
  const heatmap: HeatmapDay[] = last90.map((day) => {
    const stat = dayStats.get(day);
    return {
      day,
      count: stat?.count ?? 0,
      solved: stat?.solved ?? false,
    };
  });

  const last7 = buildLastNDays(7);
  const last7Set = new Set(last7);
  const weekQuests = quests.filter((q) => last7Set.has(q.day_key));
  const weekSolved = weekQuests.filter((q) => q.status === "solved");
  const weekMinutes = weekSolved
    .map((q) => q.solve_minutes)
    .filter((m): m is number => typeof m === "number" && Number.isFinite(m));
  const weekTagCounts = new Map<string, number>();
  for (const q of weekSolved) {
    for (const tag of q.tags) {
      weekTagCounts.set(tag, (weekTagCounts.get(tag) ?? 0) + 1);
    }
  }
  let topTag: string | null = null;
  let topTagCount = 0;
  for (const [tag, count] of weekTagCounts.entries()) {
    if (count > topTagCount) {
      topTag = tag;
      topTagCount = count;
    }
  }

  const weeklyReport: WeeklyReportCard = {
    weekStart: last7[0],
    weekEnd: last7[last7.length - 1],
    questsSolved: weekSolved.length,
    questsAttempted: weekQuests.length,
    streakCurrent: activeStreak,
    bonusBadges: weekSolved.filter((q) => q.bonus_badge).length,
    avgSolveMinutes:
      weekMinutes.length > 0
        ? Math.round((weekMinutes.reduce((a, b) => a + b, 0) / weekMinutes.length) * 10) / 10
        : null,
    totalHints: weekQuests.reduce((acc, q) => acc + q.hints_used, 0),
    topTag,
    verdict:
      weekSolved.length >= 6
        ? "Proper grindset week — keep the streak rolling!"
        : weekSolved.length >= 3
          ? "Solid consistency. Push one more quest this week."
          : weekSolved.length >= 1
            ? "Warm-up week complete. Lock in daily."
            : "Fresh slate. One problem today changes the graph.",
  };

  const recentQuests = quests.slice(0, 12).map((q) => toQuestView(q));
  const weakTopics = computeWeakTopics(quests);

  return NextResponse.json({
    user,
    todayQuest: todayQuestRecord ? toQuestView(todayQuestRecord) : null,
    streak: activeStreak,
    bestStreak: user.streak_best,
    solvedCount: solvedQuests.length,
    attemptedCount: quests.length,
    avgSolveMinutes,
    totalHintsUsed,
    bonusBadges,
    ratingHistory,
    weakTopics,
    recentQuests,
    heatmap,
    weeklyReport,
    memes: {
      timer_start: pickMeme("timer_start"),
      streak_lost: pickMeme("streak_lost"),
      accepted: pickMeme("accepted"),
      abandoned: pickMeme("abandoned"),
      primary: streakLost ? pickMeme("streak_lost") : pickMeme("timer_start"),
    },
  });
}
