"use client";

import Link from "next/link";
import { Award, LayoutDashboard, MessageSquare, RotateCcw, Trophy, X } from "lucide-react";
import type { MemeCard, QuestView, Verdict } from "@/lib/types";

interface VerdictModalProps {
  verdict: Verdict | "ABANDONED";
  quest: QuestView;
  meme: MemeCard | null;
  seriousMode: boolean;
  onClose: () => void;
}

export default function VerdictModal({
  verdict,
  quest,
  meme,
  seriousMode,
  onClose,
}: VerdictModalProps) {
  const isAc = verdict === "AC";
  const isAbandoned = verdict === "ABANDONED";
  const isPending = verdict === "NONE";

  const headline = isAc
    ? meme?.caption || "Accepted on Codeforces"
    : isAbandoned
    ? meme?.caption || "Quest ended"
    : isPending
    ? "No new submission found yet"
    : meme?.caption || "Wrong answer on test cases";

  const seriousHeadline = isAc
    ? "Accepted on Codeforces"
    : isAbandoned
    ? "Quest Abandoned"
    : isPending
    ? "No Submission Detected"
    : `Verdict: ${verdict}`;

  const subtext = isAc
    ? quest.bonus_badge
      ? "Solved under 20 minutes — Early Bonus badge added to your profile."
      : `Solved in ${quest.solve_minutes ?? Math.round(quest.elapsed_minutes)} min. Streak updated.`
    : isAbandoned
    ? "Discuss Room is open so you can compare approaches with friends."
    : isPending
    ? "Submit your solution on Codeforces first, then check verdict again."
    : meme?.subtext || "Review edge cases, constraints, and overflow, then try again.";

  const discussHref = `/discuss/${quest.contest_id}/${quest.problem_index}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <div className="ed-card relative w-full max-w-md overflow-hidden rounded-3xl p-6 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1.5 text-[var(--text-muted)] transition hover:text-[var(--text)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div
            className={`flex h-16 w-16 items-center justify-center rounded-2xl border text-3xl ${
              isAc
                ? "border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]"
                : isAbandoned
                ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                : isPending
                ? "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                : "border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]"
            }`}
          >
            {seriousMode ? (
              isAc ? (
                <Trophy className="h-8 w-8" />
              ) : (
                <RotateCcw className="h-8 w-8" />
              )
            ) : isAc ? (
              meme?.emoji || "🎉"
            ) : isAbandoned ? (
              meme?.emoji || "🫡"
            ) : isPending ? (
              "👀"
            ) : (
              meme?.emoji || "🤔"
            )}
          </div>

          <span
            className={`mt-4 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider ${
              isAc
                ? "bg-[var(--success-soft)] text-[var(--success)]"
                : isAbandoned
                ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                : isPending
                ? "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                : "bg-[var(--warn-soft)] text-[var(--warn)]"
            }`}
          >
            {isAc ? "Accepted" : isAbandoned ? "Abandoned" : isPending ? "Waiting" : verdict}
          </span>

          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text)]">
            {seriousMode ? seriousHeadline : headline}
          </h2>

          <p className="mt-2 text-sm text-[var(--text-muted)]">{subtext}</p>

          {isAc && quest.bonus_badge && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[var(--warn)] bg-[var(--warn-soft)] px-3.5 py-2 text-xs font-medium text-[var(--warn)]">
              <Award className="h-4 w-4" />
              Early Bonus (&lt; 20 min)
            </div>
          )}

          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            {isAc || isAbandoned ? (
              <>
                <Link
                  href={discussHref}
                  className="ed-btn-accent inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium transition"
                >
                  <MessageSquare className="h-4 w-4" />
                  Discuss Room
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="ed-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium transition"
              >
                <RotateCcw className="h-4 w-4" />
                Back to problem
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
