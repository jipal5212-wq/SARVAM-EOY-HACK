"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Flag, Loader2, Lock, Mic, Sparkles, X } from "lucide-react";
import type { QuestView } from "@/lib/types";
import { HINTS_UNLOCK_MINUTES, VOICE_UNLOCK_MINUTES } from "@/lib/timer";
import { formatClock } from "./workspaceUtils";

interface SolveTimerProps {
  quest: QuestView;
  elapsedSeconds: number;
  checkingVerdict: boolean;
  abandoning: boolean;
  onCheckVerdict: () => void;
  onAbandon: () => void;
}

export default function SolveTimer({
  quest,
  elapsedSeconds,
  checkingVerdict,
  abandoning,
  onCheckVerdict,
  onAbandon,
}: SolveTimerProps) {
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const isSolved = quest.status === "solved";
  const isAbandoned = quest.status === "abandoned";
  const isActive = quest.status === "active";

  const hintsUnlocked = isSolved || elapsedSeconds >= HINTS_UNLOCK_MINUTES * 60;
  const voiceUnlocked = isSolved || elapsedSeconds >= VOICE_UNLOCK_MINUTES * 60;

  const secondsToHints = Math.max(0, HINTS_UNLOCK_MINUTES * 60 - elapsedSeconds);
  const secondsToVoice = Math.max(0, VOICE_UNLOCK_MINUTES * 60 - elapsedSeconds);

  const focusState = isSolved || hintsUnlocked ? "done" : "active";
  const hintsState = isSolved || voiceUnlocked ? "done" : hintsUnlocked ? "active" : "locked";
  const voiceState = voiceUnlocked ? (isSolved ? "done" : "active") : "locked";

  const progressPct = Math.min(100, (elapsedSeconds / (VOICE_UNLOCK_MINUTES * 60)) * 100);

  return (
    <div className="ed-card rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
              isSolved
                ? "border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]"
                : isAbandoned
                ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
            }`}
          >
            {isSolved ? <CheckCircle2 className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight text-[var(--text)] tabular-nums">
                {formatClock(elapsedSeconds)}
              </span>
              {isActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--accent)]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)]" />
                  Live
                </span>
              )}
              {isSolved && (
                <span className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--success)]">
                  Accepted
                </span>
              )}
              {isAbandoned && (
                <span className="rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--danger)]">
                  Abandoned
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {isSolved
                ? quest.bonus_badge
                  ? "Solved under 20 min — early badge earned"
                  : "Quest complete — Voice Dost and Discuss Room open"
                : isAbandoned
                ? "Quest ended — Discuss Room is open"
                : !hintsUnlocked
                ? `Hints unlock in ${formatClock(secondsToHints)}`
                : !voiceUnlocked
                ? `Voice Dost unlocks in ${formatClock(secondsToVoice)}`
                : "All AI Dost stages unlocked"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCheckVerdict}
            disabled={checkingVerdict || isSolved}
            className="ed-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checkingVerdict ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {isSolved ? "Verified AC" : checkingVerdict ? "Checking..." : "Check Verdict"}
          </button>

          {isActive && !confirmAbandon && (
            <button
              type="button"
              onClick={() => setConfirmAbandon(true)}
              disabled={abandoning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--danger)] transition hover:border-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-50"
            >
              <Flag className="h-3.5 w-3.5" />
              Abandon
            </button>
          )}

          {isActive && confirmAbandon && (
            <div className="flex items-center gap-1.5 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-2 py-1">
              <span className="text-[11px] font-medium text-[var(--danger)]">End quest?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmAbandon(false);
                  onAbandon();
                }}
                disabled={abandoning}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--danger)] px-2 py-1 text-[11px] font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {abandoning ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmAbandon(false)}
                aria-label="Cancel abandon"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
        <div
          className={`h-full rounded-full transition-all duration-700 ${
            isSolved
              ? "bg-[var(--success)]"
              : isAbandoned
              ? "bg-[var(--danger)]"
              : voiceUnlocked
              ? "bg-[var(--accent)]"
              : hintsUnlocked
              ? "bg-[var(--success)]"
              : "bg-[var(--warn)]"
          }`}
          style={{ width: `${isSolved ? 100 : progressPct}%` }}
        />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <StageChip
          label="0–20m Focus"
          state={focusState}
          icon={<Clock className="h-3 w-3" />}
        />
        <StageChip
          label="20–30m Hints"
          state={hintsState}
          icon={hintsState === "locked" ? <Lock className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
        />
        <StageChip
          label="30m+ Voice Dost"
          state={voiceState}
          icon={voiceState === "locked" ? <Lock className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
        />
      </div>
    </div>
  );
}

function StageChip({
  label,
  state,
  icon,
}: {
  label: string;
  state: "locked" | "active" | "done";
  icon: React.ReactNode;
}) {
  const className =
    state === "active"
      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
      : state === "done"
      ? "border-[var(--border-strong)] bg-[var(--success-soft)] text-[var(--success)]"
      : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-soft)]";

  return (
    <div
      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${className}`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </div>
  );
}
