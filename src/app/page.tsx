"use client";

import Link from "next/link";
import { ArrowRight, Code2, Lightbulb, Mic, Moon, Sun, Users } from "lucide-react";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";

export default function HomePage() {
  const { isLight, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <FcpLogo className="h-8 w-auto" />
            <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
              cp with friends
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/solo"
              className="text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Solo
            </Link>
            <Link
              href="/spaces"
              className="hidden text-sm text-[var(--text-muted)] transition hover:text-[var(--text)] sm:inline"
            >
              Friends
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-20 pt-14 sm:pt-20">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
            No login required · C++20 · Sarvam AI
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
            Practice Codeforces, solo or with friends.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
            Jump straight into any Codeforces problem without creating an account. Write C++20, run test cases, copy your code to submit on Codeforces, and use Sarvam hints and voice discussion when you need a nudge.
          </p>
        </div>

        <section className="mt-12 grid gap-5 md:grid-cols-2">
          <div className="ed-card flex flex-col justify-between rounded-2xl p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Code2 className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--success)]">
                  Ready now
                </span>
              </div>
              <h2 className="mt-5 text-2xl font-semibold tracking-tight">Solve Solo</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
                Type a Codeforces problem number like <span className="font-mono text-[var(--text)]">1750C</span> or <span className="font-mono text-[var(--text)]">112B</span>. Read the task overview, paste sample cases, code in C++20 with GCC 14.1, and talk through your approach with Sarvam voice and hints.
              </p>
            </div>
            <Link
              href="/solo"
              className="ed-btn-accent mt-7 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition"
            >
              Start solving solo
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="ed-card flex flex-col justify-between rounded-2xl p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]">
                  <Users className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--success)]">
                  Ready now
                </span>
              </div>
              <h2 className="mt-5 text-2xl font-semibold tracking-tight">Solve with Friends</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
                Create or join a space with up to 5 friends. The host sets the timer and starts everyone together, funny reactions fly during the grind, and everyone&apos;s code unlocks read-only when time is up.
              </p>
            </div>
            <Link
              href="/spaces"
              className="ed-btn-primary mt-7 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition"
            >
              Create or join space
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <section className="mt-14 border-t border-[var(--border)] pt-10">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            How solo mode works
          </p>
          <div className="mt-6 grid gap-6 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Code2 className="h-4 w-4 text-[var(--accent)]" />
                Load &amp; code in C++20
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Enter any problem ID. Sarvam immediately prepares internal editorial notes in the background while you code and run test cases on GCC 14.1.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Lightbulb className="h-4 w-4 text-[var(--warn)]" />
                Hints at 20 minutes
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Three structured levels—nudge, key idea, and approach outline—grounded in your current C++ code without handing over the full solution.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Mic className="h-4 w-4 text-[var(--success)]" />
                Voice discussion at 30 minutes
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Speak in Hinglish, Hindi, or English with Sarvam Saaras speech-to-text, Sarvam 105B reasoning, and Bulbul voice playback.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 text-xs text-[var(--text-muted)]">
          <span>F*cp · cp with friends</span>
          <span>Powered by Sarvam AI &amp; Codeforces API</span>
        </div>
      </footer>
    </div>
  );
}
