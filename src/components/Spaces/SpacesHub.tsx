"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, Crown, Moon, Plus, RefreshCw, Sun, Users } from "lucide-react";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";
import type { SpaceSummary } from "./spaceTypes";

const DURATION_PRESETS = [15, 30, 45, 60, 90];
const NICK_KEY = "fcp-nickname";

function extractSpaceCode(raw: string): string {
  const trimmed = raw.trim();
  const pathMatch = trimmed.match(/\/spaces\/([A-Za-z0-9]{4,12})/);
  if (pathMatch) {
    return pathMatch[1].toUpperCase();
  }
  return trimmed.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
}

export function SpacesHub() {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [nickname, setNickname] = useState("");
  const [spaces, setSpaces] = useState<SpaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [sharedStore, setSharedStore] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [roomName, setRoomName] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [joinCode, setJoinCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(NICK_KEY);
      if (saved) setNickname(saved);
    } catch {
      return;
    }
  }, []);

  const persistNick = (val: string) => {
    setNickname(val);
    try {
      window.localStorage.setItem(NICK_KEY, val);
    } catch {
      return;
    }
  };

  const fetchSpaces = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/spaces", { cache: "no-store" });
      if (!res.ok) {
        setLoadError("Could not load active spaces right now.");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        spaces?: SpaceSummary[];
        sharedStore?: boolean;
      };
      setSpaces(Array.isArray(data.spaces) ? data.spaces : []);
      if (typeof data.sharedStore === "boolean") {
        setSharedStore(data.sharedStore);
      }
    } catch {
      setLoadError("Network error while loading spaces.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSpaces();
  }, [fetchSpaces]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = nickname.trim();
    if (!cleanNick) {
      setError("Enter a temporary name first.");
      document.getElementById("spaces-display-name")?.focus();
      return;
    }
    const cleanName = roomName.trim();
    if (!cleanName) {
      setError("Enter a name for your space.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          nickname: cleanNick,
          durationMinutes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: { code: string };
        error?: string;
      };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not create space.");
        return;
      }
      router.push(`/spaces/${data.space.code}`);
    } catch {
      setError("Network error while creating space. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = nickname.trim();
    if (!cleanNick) {
      setError("Enter a temporary name first.");
      document.getElementById("spaces-display-name")?.focus();
      return;
    }
    const cleaned = extractSpaceCode(joinCode);
    if (!cleaned) {
      setError("Enter a space ID or paste an invite link.");
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await fetch("/api/spaces/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleaned,
          nickname: cleanNick,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: { code: string };
        error?: string;
      };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not join space.");
        return;
      }
      router.push(`/spaces/${data.space.code}`);
    } catch {
      setError("Network error while joining space. Please try again.");
    } finally {
      setJoining(false);
    }
  };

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
              <Link href="/spaces" className="font-medium text-[var(--text)]">
                Spaces
              </Link>
              <Link href="/contests" className="hover:text-[var(--text)]">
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
            Shared rooms · No login · Max 5 coders
          </p>
          <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight sm:text-5xl">
            Race a problem together.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--text-muted)]">
            Create a room and share its ID with up to four friends. The host picks the problem, sets the clock, and starts everyone on the same synced countdown. Trade quick reactions during the round—and compare C++ code once time ends.
          </p>
        </div>

        <div className="mt-8 max-w-xs">
          <label
            htmlFor="spaces-display-name"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-muted)]"
          >
            <span>Your temporary name</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              Required
            </span>
          </label>
          <input
            id="spaces-display-name"
            type="text"
            value={nickname}
            onChange={(e) => persistNick(e.target.value)}
            maxLength={24}
            required
            placeholder="e.g. Arjun or cf_handle"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
          />
          <p className="mt-1.5 text-[11px] text-[var(--text-soft)]">
            Used only inside this space — no account needed.
          </p>
        </div>

        {!sharedStore && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-[var(--warn)]/40 bg-[var(--warn-soft)] px-4 py-3 text-sm text-[var(--warn)]"
          >
            Shared Spaces need <span className="font-semibold">Upstash Redis</span> (free tier) connected under Vercel Project → Storage so all room actions and problem loads sync across serverless instances. <Link href="/solo" className="font-medium underline">Solo mode</Link> works right now without it.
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
              <h2 className="text-xl font-semibold tracking-tight">Create space</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                <Crown className="h-3 w-3" /> Host
              </span>
            </div>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Name your room and set the round length. You decide when the clock starts.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="spaces-room-name"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Space name
                </label>
                <input
                  id="spaces-room-name"
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Evening Div. 2 grind"
                  maxLength={60}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="font-medium">Timer duration</span>
                  <span className="font-mono">{durationMinutes} min</span>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Timer presets">
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={durationMinutes === mins}
                      onClick={() => setDurationMinutes(mins)}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                        durationMinutes === mins
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating || !roomName.trim()}
              className="ed-btn-accent mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "Creating…" : "Create space & get ID"}
            </button>
          </form>

          <form
            onSubmit={handleJoin}
            className="ed-card flex flex-col justify-between rounded-2xl p-6"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold tracking-tight">Join space</h2>
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  max 5
                </span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Enter a 6-character space ID or paste the full invite link a friend shared.
              </p>

              <div className="mt-5">
                <label
                  htmlFor="spaces-join-code"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Space ID or invite link
                </label>
                <input
                  id="spaces-join-code"
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => {
                    const next = e.target.value;
                    setJoinCode(next.includes("/spaces/") ? extractSpaceCode(next) : next.toUpperCase());
                  }}
                  placeholder="K7P4MQ"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 font-mono text-base uppercase tracking-[0.2em] text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs leading-relaxed text-[var(--text-muted)]">
                <p className="font-medium text-[var(--text)]">Room rules</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>Only the creator picks the problem, sets duration, and starts the clock.</li>
                  <li>Hints unlock at 20:00 — no early reveal during a round.</li>
                  <li>After time runs out, everyone can view each other&apos;s code read-only.</li>
                </ul>
              </div>
            </div>

            <button
              type="submit"
              disabled={joining || !extractSpaceCode(joinCode)}
              className="ed-btn-primary mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition disabled:opacity-50"
            >
              {joining ? "Joining…" : "Join space"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        <section className="mt-12">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-sm font-medium">Your spaces</h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {loading ? "Loading…" : `${spaces.length} total`}
            </span>
          </div>

          {loadError ? (
            <div
              role="alert"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-5 py-4 text-sm text-[var(--danger)]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchSpaces()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface)]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : loading ? (
            <div className="mt-4 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              {[0, 1].map((row) => (
                <div key={row} className="animate-pulse px-5 py-4">
                  <div className="h-4 w-48 rounded bg-[var(--surface-subtle)]" />
                  <div className="mt-2 h-3 w-64 rounded bg-[var(--surface-subtle)]" />
                </div>
              ))}
            </div>
          ) : spaces.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-[var(--border-strong)] p-8 text-center text-sm text-[var(--text-muted)]">
              No active spaces yet. Create one above or join with a friend&apos;s ID.
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              {spaces.map((s) => (
                <Link
                  key={s.code}
                  href={`/spaces/${s.code}`}
                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-[var(--surface-subtle)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{s.name}</span>
                      <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {s.code}
                      </span>
                      {s.isOwner && (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                          <Crown className="h-2.5 w-2.5" /> Host
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                      {s.problemKey
                        ? `${s.problemKey} — ${s.problemName}${
                            s.problemRating ? ` (${s.problemRating})` : ""
                          }`
                        : "Waiting for problem ID"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1 font-mono text-[var(--text-muted)]">
                      <Clock className="h-3.5 w-3.5" />
                      {s.timerEnded ? "Ended" : s.startedAt ? "Live" : `${s.durationMinutes}m`}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[var(--text-muted)]">
                      <Users className="h-3.5 w-3.5" />
                      {s.memberCount}/{s.maxMembers}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
