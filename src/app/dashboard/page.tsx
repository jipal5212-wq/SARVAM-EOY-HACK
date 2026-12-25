"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Lightbulb,
  Loader2,
  MessageSquare,
  Play,
  Trophy,
  Users,
} from "lucide-react";
import type {
  HeatmapDay,
  MemeCard as MemeItem,
  QuestRecord,
  QuestView,
  RatingPoint,
  TopicStat,
  UserRecord,
  WeeklyReportCard,
} from "@/lib/types";
import { Nav } from "@/components/Nav";
import { MemeCard } from "@/components/MemeCard";
import { JourneyCharts } from "@/components/JourneyCharts";

interface DashboardApiPayload {
  user: UserRecord;
  todayQuest: QuestView | null;
  streak?: number;
  bestStreak?: number;
  solvedCount?: number;
  avgSolveMinutes?: number | null;
  totalHintsUsed?: number;
  bonusBadges?: number;
  ratingHistory?: RatingPoint[];
  ratingGraph?: RatingPoint[];
  weakTopics?: TopicStat[];
  recentQuests?: QuestRecord[];
  heatmap?: HeatmapDay[];
  weeklyReport?: WeeklyReportCard;
  memes?: Record<string, MemeItem | MemeItem[] | undefined>;
}

function pickDashboardMeme(
  memes: DashboardApiPayload["memes"],
  category: "timer_start" | "streak_lost"
): MemeItem | null {
  if (!memes) return null;
  const entry = memes[category];
  if (!entry) return null;
  if (Array.isArray(entry)) return entry[0] ?? null;
  return entry;
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [startingQuest, setStartingQuest] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/");
          return;
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          if (active) setError(payload.error || "Could not load dashboard.");
          return;
        }
        const payload = (await res.json()) as DashboardApiPayload;
        if (!active) return;
        if (!payload.user) {
          router.replace("/");
          return;
        }
        if (!payload.user.cf_verified) {
          router.replace("/onboarding");
          return;
        }
        setData(payload);
      } catch {
        if (active) setError("Network error loading dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDashboard();
    return () => {
      active = false;
    };
  }, [router]);

  const handleStartQuest = async () => {
    setError(null);
    setStartingQuest(true);
    try {
      const res = await fetch("/api/quest/start", { method: "POST" });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(payload.error || "Could not start today's quest.");
        setStartingQuest(false);
        return;
      }
      router.push("/quest");
    } catch {
      setError("Network error starting quest.");
      setStartingQuest(false);
    }
  };

  const derivedStats = useMemo(() => {
    if (!data) return null;
    const recent = data.recentQuests ?? [];
    const solvedQuests = recent.filter((q) => q.status === "solved");
    const avgFromRecent =
      solvedQuests.length > 0
        ? Math.round(
            solvedQuests.reduce((acc, q) => acc + (q.solve_minutes ?? 0), 0) / solvedQuests.length
          )
        : null;
    const hintsFromRecent = recent.reduce((acc, q) => acc + (q.hints_used ?? 0), 0);
    const bonusFromRecent = recent.filter((q) => q.bonus_badge).length;

    const streak = data.streak ?? data.user.streak_current ?? 0;
    const bestStreak = data.bestStreak ?? data.user.streak_best ?? 0;
    const solvedCount = data.solvedCount ?? data.user.total_solved ?? 0;
    const avgSolveMinutes =
      data.avgSolveMinutes !== undefined
        ? data.avgSolveMinutes
        : data.weeklyReport?.avgSolveMinutes ?? avgFromRecent;
    const totalHintsUsed = data.totalHintsUsed ?? data.weeklyReport?.totalHints ?? hintsFromRecent;
    const bonusBadges = data.bonusBadges ?? data.weeklyReport?.bonusBadges ?? bonusFromRecent;

    return {
      streak,
      bestStreak,
      solvedCount,
      avgSolveMinutes,
      totalHintsUsed,
      bonusBadges,
    };
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div className="ed-card flex items-center gap-3 rounded-xl px-5 py-3 font-mono text-sm text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          <span>Loading your dashboard...</span>
        </div>
      </div>
    );
  }

  if (!data || !derivedStats) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <Nav user={null} />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <p className="font-mono text-sm text-[var(--danger)]">
            {error || "Unable to load dashboard."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="ed-btn-primary mt-4 rounded-lg px-4 py-2 font-mono text-xs font-medium"
          >
            Retry
          </button>
        </main>
      </div>
    );
  }

  const { user, todayQuest } = data;
  const recentQuests = data.recentQuests ?? [];
  const ratingHistory = data.ratingHistory ?? data.ratingGraph ?? [];
  const weakTopics = data.weakTopics ?? [];
  const heatmap = data.heatmap ?? [];
  const weeklyReport: WeeklyReportCard = data.weeklyReport ?? {
    weekStart: "",
    weekEnd: "",
    questsSolved: derivedStats.solvedCount,
    questsAttempted: recentQuests.length,
    streakCurrent: derivedStats.streak,
    bonusBadges: derivedStats.bonusBadges,
    avgSolveMinutes: derivedStats.avgSolveMinutes,
    totalHints: derivedStats.totalHintsUsed,
    topTag: weakTopics[0]?.tag ?? null,
    verdict: "Keep showing up for one quest a day.",
  };

  const memeCategory =
    derivedStats.streak === 0 && recentQuests.length > 0 ? "streak_lost" : "timer_start";
  const dashboardMeme =
    (data.memes?.primary && !Array.isArray(data.memes.primary) ? data.memes.primary : null) ??
    pickDashboardMeme(data.memes, memeCategory);

  const kpiCards = [
    {
      label: "Current streak",
      value: `${derivedStats.streak}d`,
      color: "var(--accent)",
      icon: Flame,
    },
    {
      label: "Best streak",
      value: `${derivedStats.bestStreak}d`,
      color: "var(--warn)",
      icon: Trophy,
    },
    {
      label: "Quests solved",
      value: `${derivedStats.solvedCount}`,
      color: "var(--success)",
      icon: CheckCircle2,
    },
    {
      label: "Avg time",
      value: derivedStats.avgSolveMinutes !== null ? `${derivedStats.avgSolveMinutes}m` : "—",
      color: "var(--text-muted)",
      icon: Clock,
    },
    {
      label: "Hints used",
      value: `${derivedStats.totalHintsUsed}`,
      color: "var(--text-muted)",
      icon: Lightbulb,
    },
    {
      label: "Early badges",
      value: `${derivedStats.bonusBadges}`,
      color: "var(--warn)",
      icon: Award,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Nav
        user={user}
        onUserUpdate={(updated) => setData((prev) => (prev ? { ...prev, user: updated } : prev))}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        {error && (
          <div
            className="rounded-xl border bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
            style={{ borderColor: "var(--danger)" }}
          >
            {error}
          </div>
        )}

        <section className="ed-card rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="mb-3 flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="ed-subtle rounded-md px-2.5 py-0.5 font-medium text-[var(--text)]">
                  @{user.cf_handle}
                </span>
                <span className="ed-subtle rounded-md px-2.5 py-0.5 text-[var(--text-muted)]">
                  {user.cf_rating > 0
                    ? `${user.cf_rating} · ${user.cf_rank}`
                    : "Unrated · Target 800"}
                </span>
                {todayQuest && (
                  <span
                    className={`rounded-md px-2.5 py-0.5 font-medium uppercase ${
                      todayQuest.status === "solved"
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : todayQuest.status === "active"
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "ed-subtle text-[var(--text-muted)]"
                    }`}
                  >
                    {todayQuest.status}
                  </span>
                )}
              </div>

              {!todayQuest ? (
                <>
                  <h1 className="text-3xl font-semibold tracking-tight text-[var(--text)] sm:text-4xl">
                    Ready for today&apos;s <span className="text-[var(--accent)]">+200</span> quest?
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                    One Codeforces problem slightly above your current rating. The timer starts when
                    you begin.
                  </p>
                </>
              ) : todayQuest.status === "active" ? (
                <>
                  <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
                    {todayQuest.problem_key} · {todayQuest.problem_name}
                  </h1>
                  <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">
                    Rating {todayQuest.problem_rating} · {todayQuest.elapsed_minutes}m elapsed ·
                    stage: <span className="uppercase text-[var(--accent)]">{todayQuest.stage}</span>
                  </p>
                </>
              ) : (
                <>
                  <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
                    {todayQuest.status === "solved"
                      ? "Today's quest solved"
                      : "Today's quest ended"}
                    :{" "}
                    <span
                      className={
                        todayQuest.status === "solved"
                          ? "text-[var(--success)]"
                          : "text-[var(--text-muted)]"
                      }
                    >
                      {todayQuest.problem_key}
                    </span>
                  </h1>
                  <p className="mt-2 text-sm text-[var(--text-muted)]">
                    {todayQuest.problem_name}
                    {todayQuest.solve_minutes !== null
                      ? ` · solved in ${todayQuest.solve_minutes}m`
                      : ""}
                    {todayQuest.bonus_badge ? " · Early bonus earned" : ""}
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!todayQuest && (
                <button
                  type="button"
                  onClick={handleStartQuest}
                  disabled={startingQuest}
                  className="ed-btn-accent inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition disabled:opacity-60"
                >
                  {startingQuest ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  <span>Start today&apos;s quest</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              {todayQuest?.status === "active" && (
                <Link
                  href="/quest"
                  className="ed-btn-accent inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Continue quest</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}

              {todayQuest?.status === "solved" && (
                <>
                  <Link
                    href="/quest"
                    className="ed-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>View solved quest</span>
                  </Link>
                  <Link
                    href={`/discuss/${todayQuest.contest_id}/${todayQuest.problem_index}`}
                    className="ed-subtle inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
                  >
                    <MessageSquare className="h-4 w-4 text-[var(--accent)]" />
                    <span>Discuss</span>
                  </Link>
                </>
              )}

              {todayQuest?.status === "abandoned" && (
                <>
                  <Link
                    href="/quest"
                    className="ed-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition"
                  >
                    <span>Open quest</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href={`/discuss/${todayQuest.contest_id}/${todayQuest.problem_index}`}
                    className="ed-subtle inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
                  >
                    <MessageSquare className="h-4 w-4 text-[var(--accent)]" />
                    <span>Discuss</span>
                  </Link>
                </>
              )}

              <Link
                href="/spaces"
                className="ed-subtle inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
              >
                <Users className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Open Spaces</span>
              </Link>
            </div>
          </div>
        </section>

        <MemeCard meme={dashboardMeme} seriousMode={user.serious_mode} compact />

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="ed-card rounded-2xl p-4 transition hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    {card.label}
                  </span>
                  <Icon className="h-4 w-4 shrink-0" style={{ color: card.color }} />
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text)]">
                  {card.value}
                </div>
              </div>
            );
          })}
        </section>

        <JourneyCharts
          ratingHistory={ratingHistory}
          weakTopics={weakTopics}
          heatmap={heatmap}
          weeklyReport={weeklyReport}
          cfHandle={user.cf_handle}
          cfRating={user.cf_rating}
        />

        <section className="ed-card overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">Recent quests</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Discussion rooms open once a quest is solved or ended.
              </p>
            </div>
            <Link
              href="/friends"
              className="font-mono text-xs text-[var(--accent)] transition hover:underline"
            >
              View friends →
            </Link>
          </div>

          {recentQuests.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="font-mono text-sm text-[var(--text)]">No quests yet.</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Start today&apos;s quest above to begin your streak.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3">Problem</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Hints</th>
                    <th className="px-5 py-3 text-right">Room</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {recentQuests.map((quest) => {
                    const roomUnlocked = quest.status === "solved" || quest.status === "abandoned";
                    return (
                      <tr
                        key={quest.id}
                        className="transition hover:bg-[var(--surface-subtle)]"
                      >
                        <td className="px-5 py-3.5 font-mono text-xs text-[var(--text-muted)]">
                          {quest.day_key}
                        </td>
                        <td className="px-4 py-3.5">
                          <a
                            href={quest.problem_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] transition hover:text-[var(--accent)]"
                          >
                            <span className="font-mono text-xs text-[var(--accent)]">
                              {quest.problem_key}
                            </span>
                            <span>{quest.problem_name}</span>
                            <ExternalLink className="h-3 w-3 text-[var(--text-soft)]" />
                          </a>
                          {quest.bonus_badge && (
                            <span className="ml-2 inline-flex items-center rounded bg-[var(--warn-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--warn)]">
                              EARLY
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[var(--text-muted)]">
                          {quest.problem_rating}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${
                              quest.status === "solved"
                                ? "bg-[var(--success-soft)] text-[var(--success)]"
                                : quest.status === "active"
                                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                                : "ed-subtle text-[var(--text-muted)]"
                            }`}
                          >
                            {quest.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[var(--text-muted)]">
                          {quest.solve_minutes !== null ? `${quest.solve_minutes}m` : "—"}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[var(--text-muted)]">
                          {quest.hints_used}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {roomUnlocked ? (
                            <Link
                              href={`/discuss/${quest.contest_id}/${quest.problem_index}`}
                              className="ed-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-medium text-[var(--accent)] transition hover:border-[var(--border-strong)]"
                            >
                              <MessageSquare className="h-3 w-3" />
                              <span>Discuss</span>
                            </Link>
                          ) : (
                            <Link
                              href="/quest"
                              className="ed-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                            >
                              <span>Resume</span>
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
