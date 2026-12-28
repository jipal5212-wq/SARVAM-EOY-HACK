"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Crown,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";
import {
  CONTEST_DURATION_PRESETS,
  DEFAULT_CONTEST_DURATION_MINUTES,
  DISPLAY_NAME_STORAGE_KEY,
  extractContestCode,
  formatClock,
  MAX_CONTEST_DURATION_MINUTES,
  MAX_CONTEST_MEMBERS,
  MAX_CONTEST_PROBLEMS,
  MIN_CONTEST_DURATION_MINUTES,
  MIN_CONTEST_PROBLEMS,
  type ContestSummary,
} from "./contestTypes";

const PROBLEM_LABELS = ["A", "B", "C", "D", "E", "F"];
const PROBLEM_PLACEHOLDERS = [
  "1750C or Codeforces URL",
  "1900A or Codeforces URL",
  "https://codeforces.com/problemset/problem/112/B",
  "Problem D link or ID",
  "Problem E link or ID",
  "Problem F link or ID",
];

function phaseBadge(phase: ContestSummary["phase"], remainingSeconds: number) {
  if (phase === "running") {
    return {
      label: `Live · ${formatClock(remainingSeconds)}`,
      className: "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]",
    };
  }
  if (phase === "ended") {
    return {
      label: "Ended",
      className: "border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]",
    };
  }
  return {
    label: "Lobby",
    className: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]",
  };
}

export function ContestsHub() {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [displayName, setDisplayName] = useState("");
  const [contests, setContests] = useState<ContestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [sharedStore, setSharedStore] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contestName, setContestName] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_CONTEST_DURATION_MINUTES);
  const [durationInput, setDurationInput] = useState(String(DEFAULT_CONTEST_DURATION_MINUTES));
  const [problemInputs, setProblemInputs] = useState<string[]>([""]);
  const [joinCode, setJoinCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DISPLAY_NAME_STORAGE_KEY);
      if (saved) setDisplayName(saved);
    } catch {
      return;
    }
  }, []);

  const persistDisplayName = (value: string) => {
    setDisplayName(value);
    try {
      window.localStorage.setItem(DISPLAY_NAME_STORAGE_KEY, value);
    } catch {
      return;
    }
  };

  const fetchContests = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/contests", { cache: "no-store" });
      if (!res.ok) {
        setLoadError("Could not load active contests right now.");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        contests?: ContestSummary[];
        sharedStore?: boolean;
      };
      setContests(Array.isArray(data.contests) ? data.contests : []);
      if (typeof data.sharedStore === "boolean") {
        setSharedStore(data.sharedStore);
      }
    } catch {
      setLoadError("Network error while loading contests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchContests();
  }, [fetchContests]);

  const applyDuration = (mins: number) => {
    const clamped = Math.max(
      MIN_CONTEST_DURATION_MINUTES,
      Math.min(MAX_CONTEST_DURATION_MINUTES, Math.round(mins))
    );
    setDurationMinutes(clamped);
    setDurationInput(String(clamped));
  };

  const handleProblemChange = (index: number, value: string) => {
    setProblemInputs((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const handleAddProblemSlot = () => {
    setProblemInputs((prev) => (prev.length >= MAX_CONTEST_PROBLEMS ? prev : [...prev, ""]));
  };

  const handleRemoveProblemSlot = (index: number) => {
    setProblemInputs((prev) =>
      prev.length <= MIN_CONTEST_PROBLEMS ? prev : prev.filter((_, idx) => idx !== index)
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = contestName.trim();
    if (!cleanName) {
      setError("Enter a name for your contest.");
      return;
    }
    const cleanedProblems = problemInputs.map((item) => item.trim()).filter(Boolean);
    if (cleanedProblems.length < MIN_CONTEST_PROBLEMS) {
      setError("Add at least one Codeforces problem ID or URL.");
      return;
    }
    const parsedDuration = Number(durationInput);
    const finalDuration =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? Math.max(
            MIN_CONTEST_DURATION_MINUTES,
            Math.min(MAX_CONTEST_DURATION_MINUTES, Math.round(parsedDuration))
          )
        : durationMinutes;

    const cleanHost = displayName.trim();
    if (!cleanHost) {
      setError("Enter a temporary name first.");
      document.getElementById("contests-display-name")?.focus();
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          hostName: cleanHost,
          durationMinutes: finalDuration,
          problemInputs: cleanedProblems.slice(0, MAX_CONTEST_PROBLEMS),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: { code: string };
        sharedStore?: boolean;
        error?: string;
      };
      if (typeof data.sharedStore === "boolean") {
        setSharedStore(data.sharedStore);
      }
      if (!res.ok || !data.contest) {
        setError(data.error || "Could not create contest.");
        return;
      }
      router.push(`/contests/${data.contest.code}`);
    } catch {
      setError("Network error while creating contest. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDisplayName = displayName.trim();
    if (!cleanDisplayName) {
      setError("Enter a temporary name first.");
      document.getElementById("contests-display-name")?.focus();
      return;
    }
    const cleaned = extractContestCode(joinCode);
    if (!cleaned) {
      setError("Enter a contest ID or paste an invite link.");
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await fetch("/api/contests/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleaned,
          displayName: cleanDisplayName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: { code: string };
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setError(data.error || "Could not join contest.");
        return;
      }
      router.push(`/contests/${data.contest.code}`);
    } catch {
      setError("Network error while joining contest. Please try again.");
    } finally {
      setJoining(false);
    }
  };

  const filledProblemsCount = problemInputs.filter((item) => item.trim().length > 0).length;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <div className="flex items-center gap-5 sm:gap-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="F*cp home">
              <FcpLogo className="h-8 w-auto" />
              <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
                cp with friends
              </span>
            </Link>
            <nav className="flex items-center gap-4 text-sm text-[var(--text-muted)] sm:gap-5">
              <Link href="/solo" className="hover:text-[var(--text)]">
                Solo
              </Link>
              <Link href="/spaces" className="hover:text-[var(--text)]">
                Spaces
              </Link>
              <Link href="/contests" className="font-medium text-[var(--text)]">
                Contests
              </Link>
            </nav>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-12">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Full contest mode · Synced clock · Max {MAX_CONTEST_MEMBERS} contestants
          </p>
          <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight sm:text-5xl">
            Run a private contest.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--text-muted)]">
            Bundle up to {MAX_CONTEST_PROBLEMS} Codeforces problems, invite up to {MAX_CONTEST_MEMBERS - 1} friends with a single ID, and compete on a synced countdown. Pure contest mode—zero hints, clean standings, and read-only code review after the clock hits zero.
          </p>
        </div>

        <div className="mt-8 max-w-xs">
          <label
            htmlFor="contests-display-name"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-muted)]"
          >
            <span>Your temporary name</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              Required
            </span>
          </label>
          <input
            id="contests-display-name"
            type="text"
            value={displayName}
            onChange={(e) => persistDisplayName(e.target.value)}
            maxLength={24}
            required
            placeholder="e.g. Meera or cf_handle"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
          />
          <p className="mt-1.5 text-[11px] text-[var(--text-soft)]">
            Shown on standings during this contest — erased when closed.
          </p>
        </div>

        {!sharedStore && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-[var(--warn)]/40 bg-[var(--warn-soft)] px-4 py-3 text-sm text-[var(--warn)]"
          >
            Shared Contests need <span className="font-semibold">Upstash Redis</span> (free tier) connected under Vercel Project → Storage so all room actions and standings sync across serverless instances. <Link href="/solo" className="font-medium underline">Solo mode</Link> works right now without it.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        )}

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <form onSubmit={handleCreate} className="ed-card flex flex-col rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold tracking-tight">Create a contest</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                <Crown className="h-3 w-3" /> Host
              </span>
            </div>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Pick {MIN_CONTEST_PROBLEMS}–{MAX_CONTEST_PROBLEMS} problems and set the clock. You control when the contest starts and ends.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="contest-name"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Contest name
                </label>
                <input
                  id="contest-name"
                  type="text"
                  required
                  value={contestName}
                  onChange={(e) => setContestName(e.target.value)}
                  placeholder="Sunday Div. 2 Mashup"
                  maxLength={70}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="font-medium">Duration ({MIN_CONTEST_DURATION_MINUTES}–{MAX_CONTEST_DURATION_MINUTES}m)</span>
                  <span className="font-mono">{durationMinutes} min</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Duration presets">
                  {CONTEST_DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={durationMinutes === mins}
                      onClick={() => applyDuration(mins)}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs transition ${
                        durationMinutes === mins
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                  <input
                    id="contest-duration-custom"
                    type="number"
                    min={MIN_CONTEST_DURATION_MINUTES}
                    max={MAX_CONTEST_DURATION_MINUTES}
                    value={durationInput}
                    onChange={(e) => {
                      setDurationInput(e.target.value);
                      const n = Number(e.target.value);
                      if (
                        Number.isFinite(n) &&
                        n >= MIN_CONTEST_DURATION_MINUTES &&
                        n <= MAX_CONTEST_DURATION_MINUTES
                      ) {
                        setDurationMinutes(Math.round(n));
                      }
                    }}
                    onBlur={() => {
                      const n = Number(durationInput);
                      applyDuration(Number.isFinite(n) && n > 0 ? n : durationMinutes);
                    }}
                    aria-label="Custom contest duration in minutes"
                    className="w-20 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="font-medium">Questions ({problemInputs.length}/{MAX_CONTEST_PROBLEMS})</span>
                  <button
                    type="button"
                    onClick={handleAddProblemSlot}
                    disabled={problemInputs.length >= MAX_CONTEST_PROBLEMS}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 font-mono text-[11px] font-medium text-[var(--text)] transition hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    <Plus className="h-3 w-3" /> Add question
                  </button>
                </div>

                <div className="space-y-2">
                  {problemInputs.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] font-mono text-xs font-semibold text-[var(--text-muted)]">
                        {PROBLEM_LABELS[idx] ?? idx + 1}
                      </span>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => handleProblemChange(idx, e.target.value)}
                        placeholder={PROBLEM_PLACEHOLDERS[idx] ?? "Problem ID or URL"}
                        aria-label={`Problem ${PROBLEM_LABELS[idx] ?? idx + 1} link or ID`}
                        className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                      />
                      {problemInputs.length > MIN_CONTEST_PROBLEMS && (
                        <button
                          type="button"
                          onClick={() => handleRemoveProblemSlot(idx)}
                          aria-label={`Remove question ${PROBLEM_LABELS[idx] ?? idx + 1}`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--danger)]/40 hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating || !contestName.trim() || filledProblemsCount < MIN_CONTEST_PROBLEMS}
              className="ed-btn-accent mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "Creating…" : "Create contest & get ID"}
            </button>
          </form>

          <form
            onSubmit={handleJoin}
            className="ed-card flex flex-col justify-between rounded-2xl p-6"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold tracking-tight">Join a contest</h2>
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  max {MAX_CONTEST_MEMBERS}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Enter a 6-character contest ID or paste the invite link shared by the host.
              </p>

              <div className="mt-5">
                <label
                  htmlFor="contests-join-code"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Contest ID or invite link
                </label>
                <input
                  id="contests-join-code"
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => {
                    const next = e.target.value;
                    setJoinCode(next.includes("/contests/") ? extractContestCode(next) : next.toUpperCase());
                  }}
                  placeholder="R9M2KP"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 font-mono text-base uppercase tracking-[0.2em] text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs leading-relaxed text-[var(--text-muted)]">
                <p className="font-medium text-[var(--text)]">Contest rules</p>
                <ul className="mt-2 list-disc space-y-1.5 pl-4">
                  <li>No hints during contest</li>
                  <li>Synced clock for all contestants</li>
                  <li>Submit here after submitting on Codeforces</li>
                  <li>Code revealed read-only after contest ends</li>
                  <li>Erased when host closes</li>
                </ul>
              </div>
            </div>

            <button
              type="submit"
              disabled={joining || !extractContestCode(joinCode)}
              className="ed-btn-primary mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition disabled:opacity-50"
            >
              {joining ? "Joining…" : "Join contest"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        <section className="mt-12">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-sm font-medium">Your active contests</h2>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {loading ? "Loading…" : `${contests.length} total`}
              </span>
              <button
                type="button"
                onClick={() => void fetchContests()}
                aria-label="Refresh contests"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {loadError ? (
            <div
              role="alert"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-5 py-4 text-sm text-[var(--danger)]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchContests()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface)]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : loading ? (
            <div className="mt-4 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              {[0, 1].map((row) => (
                <div key={row} className="animate-pulse px-5 py-4">
                  <div className="h-4 w-52 rounded bg-[var(--surface-subtle)]" />
                  <div className="mt-2 h-3 w-64 rounded bg-[var(--surface-subtle)]" />
                </div>
              ))}
            </div>
          ) : contests.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-[var(--border-strong)] p-8 text-center text-sm text-[var(--text-muted)]">
              No active contests yet. Create one above or join with a contest ID.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {contests.map((c) => {
                const badge = phaseBadge(c.phase, c.remainingSeconds);
                return (
                  <Link
                    key={c.code}
                    href={`/contests/${c.code}`}
                    className="ed-card flex flex-col justify-between gap-4 rounded-2xl p-5 transition hover:border-[var(--accent)]/60"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="truncate font-semibold">{c.name}</span>
                          <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                            {c.code}
                          </span>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span>Host: {c.hostHandle}</span>
                        {c.isHost && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                            <Crown className="h-2.5 w-2.5" /> You
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-muted)]">
                      <div className="flex flex-wrap items-center gap-3 font-mono">
                        <span className="inline-flex items-center gap-1">
                          <Trophy className="h-3.5 w-3.5" />
                          {c.problemCount}/{MAX_CONTEST_PROBLEMS}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {c.memberCount}/{c.maxMembers}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {c.durationMinutes}m
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                        Open <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
