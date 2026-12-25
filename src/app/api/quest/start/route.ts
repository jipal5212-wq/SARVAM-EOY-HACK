import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSolvedProblemKeys, pickDailyProblem } from "@/lib/codeforces";
import { pickMeme } from "@/lib/memes";
import { createQuest, getExcludedProblemKeys, getTodayQuest } from "@/lib/store";
import { getIstDateKey, toQuestView } from "@/lib/timer";

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!user.cf_verified || !user.cf_handle) {
    return NextResponse.json(
      { error: "Verify your Codeforces handle before starting a quest." },
      { status: 403 }
    );
  }

  const dayKey = getIstDateKey();
  const existing = await getTodayQuest(user.id, dayKey);
  if (existing) {
    return NextResponse.json({
      quest: toQuestView(existing),
      meme: pickMeme("timer_start"),
    });
  }

  const [pastKeys, cfSolvedKeys] = await Promise.all([
    getExcludedProblemKeys(user.id),
    getSolvedProblemKeys(user.cf_handle),
  ]);
  const excluded = new Set<string>([...pastKeys, ...cfSolvedKeys]);

  let problem;
  try {
    problem = await pickDailyProblem(user.cf_rating, excluded);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not fetch daily problem.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const quest = await createQuest({
    user_id: user.id,
    day_key: dayKey,
    contest_id: problem.contestId,
    problem_index: problem.index,
    problem_key: problem.key,
    problem_name: problem.name,
    problem_rating: problem.rating ?? 800,
    tags: problem.tags,
    problem_url: problem.url,
    pasted_statement: "",
    sample_input: "",
    sample_output: "",
    started_at: new Date().toISOString(),
    ended_at: null,
    status: "active",
    last_verdict: "NONE",
    submission_id: null,
    solve_minutes: null,
    bonus_badge: false,
    hints_used: 0,
  });

  return NextResponse.json(
    {
      quest: toQuestView(quest),
      meme: pickMeme("timer_start"),
    },
    { status: 201 }
  );
}
