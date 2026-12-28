"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Clock,
  Code2,
  Lightbulb,
  Mic,
  Moon,
  ScanText,
  Sun,
  Trophy,
  Users,
} from "lucide-react";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";

export default function HomePage() {
  const { isLight, toggleTheme } = useTheme();
  const [previewMode, setPreviewMode] = useState<"solo" | "spaces">("solo");

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <FcpLogo className="h-7 w-auto sm:h-8" />
            <span
              aria-hidden="true"
              className="hidden border-l border-[var(--border)] pl-2.5 text-xs text-[var(--text-muted)] sm:inline"
            >
              cp with friends
            </span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-4 sm:gap-5">
            <Link
              href="/solo"
              className="text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Solo
            </Link>
            <Link
              href="/spaces"
              className="text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Spaces
            </Link>
            <Link
              href="/contests"
              className="text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Contests
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Codeforces · Solo, Spaces, or Contests
            </p>
            <h1 className="mt-4 font-serif text-4xl font-medium leading-[1.06] tracking-[-0.025em] sm:text-5xl lg:text-[3.4rem]">
              Solve Codeforces solo, with friends, or in a custom contest.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[var(--text-muted)]">
              Enter a Codeforces ID to get the formatted statement beside a C++20 editor on GCC 14.1—on your own, in a live room of up to 5, or in a timed contest of 1–6 problems. When practicing, talk through your code with <strong className="font-medium text-[var(--text)]">Codi</strong> out loud.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Link
                href="/solo"
                className="ed-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition"
              >
                <Code2 className="h-4 w-4" />
                Solve Solo
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/spaces"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text)] transition hover:bg-[var(--surface-subtle)]"
              >
                <Users className="h-4 w-4 text-[var(--text-muted)]" />
                Spaces
              </Link>
              <Link
                href="/contests"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface)]"
              >
                <Trophy className="h-4 w-4 text-[var(--text-muted)]" />
                Make Contest
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-soft)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                Zero login
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--warn)]" />
                Rooms up to 5
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-[var(--accent)]" />
                Custom contests (1–6 Qs)
              </span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-[0_24px_70px_-36px_rgba(29,28,25,0.28)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-medium text-[var(--text)]">
                    1750C · Complementary XOR
                  </span>
                  {previewMode === "spaces" && (
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                      <Clock className="h-2.5 w-2.5" /> 28:41
                    </span>
                  )}
                </div>
                <div
                  role="tablist"
                  aria-label="Workspace preview mode"
                  className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewMode === "solo"}
                    onClick={() => setPreviewMode("solo")}
                    className={`rounded-md px-2.5 py-0.5 font-medium transition ${
                      previewMode === "solo"
                        ? "bg-[var(--surface-subtle)] text-[var(--text)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Solo
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewMode === "spaces"}
                    onClick={() => setPreviewMode("spaces")}
                    className={`rounded-md px-2.5 py-0.5 font-medium transition ${
                      previewMode === "spaces"
                        ? "bg-[var(--surface-subtle)] text-[var(--text)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Space
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-12">
                <div className="border-b border-[var(--border)] p-4 sm:col-span-6 sm:border-b-0 sm:border-r">
                  <p className="text-center font-serif text-base font-semibold">
                    C. Complementary XOR
                  </p>
                  <p className="mt-0.5 text-center font-serif text-[11px] text-[var(--text-muted)]">
                    time limit 2 seconds · memory 256 megabytes
                  </p>
                  <p className="mt-3 font-serif text-[13px] leading-relaxed text-[var(--text)]">
                    You have two binary strings <span className="italic">a</span> and <span className="italic">b</span> of length <span className="italic">n</span>. Choose a range <span className="italic">[l, r]</span>, flip bits in <span className="italic">a</span> inside it, and flip bits in <span className="italic">b</span> outside it.
                  </p>
                  <div className="mt-3 overflow-hidden rounded-md border border-[var(--border)]">
                    <div className="border-b border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-[10px] font-medium text-[var(--text-muted)]">
                      Sample input
                    </div>
                    <pre className="bg-[var(--surface-subtle)]/50 px-2.5 py-1.5 font-mono text-[11px] leading-snug">
{`2
3
010
101`}
                    </pre>
                  </div>
                </div>

                <div className="flex flex-col bg-[var(--surface-subtle)]/40 sm:col-span-6">
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                    <span>solution.cpp</span>
                    <span className="text-[var(--success)]">2/2 Passed · 0.03s</span>
                  </div>
                  <pre className="flex-1 overflow-x-auto px-3 py-2.5 font-mono text-[11px] leading-[1.6] text-[var(--text)]">
{`bool same = (a == b), inv = true;
for (int i = 0; i < n; i++)
    if (a[i] == b[i]) inv = false;
if (!same && !inv) {
    cout << "NO\\n";
    return;
}`}
                  </pre>

                  <div className="border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                    {previewMode === "solo" ? (
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                          <Mic className="h-3 w-3" />
                        </span>
                        <p className="min-w-0 truncate text-[11px] text-[var(--text-muted)]">
                          <span className="font-medium text-[var(--text)]">Codi:</span>{" "}
                          Notice what happens to <span className="italic font-serif">a[i] == b[i]</span> after each flip?
                        </p>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text)]">
                            Arjun 2/2
                          </span>
                          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text-muted)]">
                            Rohan 1/2
                          </span>
                          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text-muted)]">
                            Meera …
                          </span>
                        </div>
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-xs">
                          💀
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-12 grid gap-5 md:grid-cols-3">
          <Link
            href="/solo"
            className="ed-card group flex flex-col justify-between rounded-2xl p-6 transition hover:border-[var(--border-strong)]"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Code2 className="h-5 w-5" />
                </span>
                <span className="font-mono text-[11px] text-[var(--text-soft)]">1 player</span>
              </div>
              <h2 className="mt-5 font-serif text-2xl font-medium tracking-tight">Solve Solo</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Load a problem by ID, read the formatted statement beside a warm C++20 editor, run samples on GCC 14.1, and reveal hints or talk with Codi whenever you want.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] group-hover:underline">
              Launch Solo <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          <Link
            href="/spaces"
            className="ed-card group flex flex-col justify-between rounded-2xl p-6 transition hover:border-[var(--border-strong)]"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]">
                  <Users className="h-5 w-5" />
                </span>
                <span className="font-mono text-[11px] text-[var(--text-soft)]">Up to 5</span>
              </div>
              <h2 className="mt-5 font-serif text-2xl font-medium tracking-tight">Spaces</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Create a temporary room and share the 6-character ID. The host sets the timer and starts everyone together; quick reactions keep the room lively, and code unlocks read-only at the buzzer.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text)] group-hover:underline">
              Create or join Space <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          <Link
            href="/contests"
            className="ed-card group flex flex-col justify-between rounded-2xl p-6 transition hover:border-[var(--border-strong)]"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]">
                  <Trophy className="h-5 w-5" />
                </span>
                <span className="font-mono text-[11px] text-[var(--text-soft)]">1–6 Qs · No hints</span>
              </div>
              <h2 className="mt-5 font-serif text-2xl font-medium tracking-tight">Make Contest</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Pick 1–6 Codeforces problems by ID or URL, lock the timer, invite friends, submit snapshots in-contest, and unlock submitted code read-only after time ends.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text)] group-hover:underline">
              Create or join contest <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        </section>

        <section className="mt-10 overflow-hidden rounded-2xl border border-[var(--accent)]/35 bg-[var(--surface)] p-7 sm:p-9">
          <div className="grid items-center gap-8 md:grid-cols-12">
            <div className="md:col-span-8">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
                <AudioLines className="h-3 w-3" /> Voice companion · Powered by Sarvam AI
              </span>
              <h2 className="mt-4 font-serif text-3xl font-medium tracking-tight sm:text-4xl">
                Meet Codi. Talk through your code out loud.
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
                Inside Solo (and Spaces after unlock), speak naturally—no typing needed. Powered by Silero VAD v5, Sarvam Saaras v4 STT, Sarvam-105B streaming LLM, and Bulbul v4 Flash voice, Codi reads your full numbered C++ file (up to 600 lines), latest test failures, and Vision-scanned notes, replies in sharp, lightly witty English (or Hinglish / Hindi), and stays floating open while you browse Hints or Solution.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Hands-free Silero VAD
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Code2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Full live code scan
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ScanText className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Sarvam Vision OCR notes
                </span>
              </div>
              <div className="mt-6">
                <Link
                  href="/solo"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-5 py-2.5 text-sm font-medium text-[var(--text)] transition hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]"
                >
                  <Mic className="h-4 w-4 text-[var(--accent)]" />
                  Try Codi in Solo
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
            <div className="flex flex-col items-center justify-center md:col-span-4">
              <div className="flex h-36 w-36 items-center justify-center rounded-full bg-[var(--accent-soft)]">
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-md">
                  <AudioLines className="h-10 w-10" />
                </div>
              </div>
              <div className="mt-4 flex items-center gap-1" aria-hidden="true">
                {[8, 16, 22, 14, 10, 18, 12].map((h, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-[var(--accent)]/75"
                    style={{ height: `${h}px` }}
                  />
                ))}
              </div>
              <p className="mt-3 font-mono text-[11px] text-[var(--text-muted)]">
                Codi · Live on /solo
              </p>
            </div>
          </div>
        </section>

        <section className="mt-14 border-t border-[var(--border)] pt-10">
          <div className="grid gap-8 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Code2 className="h-4 w-4 text-[var(--accent)]" />
                Editorial reading &amp; GCC 14.1
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Statements render in KaTeX with resizable panes and one-click sample execution. Copy your verified solution to submit directly on Codeforces.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Lightbulb className="h-4 w-4 text-[var(--warn)]" />
                Progressive hints at 20:00
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Three grounded tiers—nudge, key idea, and outline—tailored to your current C++ draft without spoiling code before you ask.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Mic className="h-4 w-4 text-[var(--success)]" />
                Voice discussion at 30:00
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Speak naturally in Hinglish, Hindi, or English right inside the dock and interrupt anytime while talking through edge cases.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-7">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-medium text-[var(--text)]">F*cp</span>
            <Link href="/solo" className="hover:text-[var(--text)]">
              Solo
            </Link>
            <Link href="/spaces" className="hover:text-[var(--text)]">
              Spaces
            </Link>
            <Link href="/contests" className="hover:text-[var(--text)]">
              Contests
            </Link>
            <span className="text-[var(--text-soft)]">No account needed · ephemeral rooms</span>
          </div>
          <span>Powered by Sarvam AI &amp; Codeforces API</span>
        </div>
      </footer>
    </div>
  );
}
