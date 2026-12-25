"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  Tag,
} from "lucide-react";
import type { MemeCard, QuestView } from "@/lib/types";
import { formatClock, getRatingTone } from "./workspaceUtils";

interface ProblemPanelProps {
  quest: QuestView;
  elapsedSeconds: number;
  seriousMode: boolean;
  activeMeme: MemeCard | null;
  statement: string;
  sampleInput: string;
  sampleOutput: string;
  onStatementChange: (val: string) => void;
  onSampleInputChange: (val: string) => void;
  onSampleOutputChange: (val: string) => void;
}

export default function ProblemPanel({
  quest,
  elapsedSeconds,
  seriousMode,
  activeMeme,
  statement,
  sampleInput,
  sampleOutput,
  onStatementChange,
  onSampleInputChange,
  onSampleOutputChange,
}: ProblemPanelProps) {
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const hydratedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }

    setSaveState("saving");
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quest/${quest.id}/statement`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pastedStatement: statement,
            sampleInput,
            sampleOutput,
          }),
        });
        if (!res.ok) throw new Error("Save failed");
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 700);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [quest.id, statement, sampleInput, sampleOutput]);

  const tagsUnlocked = quest.tags_visible;
  const secondsToTags = Math.max(0, 20 * 60 - elapsedSeconds);

  return (
    <div className="flex flex-col gap-3">
      <div className="ed-card rounded-2xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-xs font-medium text-[var(--text)]">
                {quest.contest_id}
                {quest.problem_index}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${getRatingTone(
                  quest.problem_rating
                )}`}
              >
                {quest.problem_rating}
              </span>
              {quest.bonus_badge && (
                <span className="rounded-md bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]">
                  Early badge &lt;20m
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-[var(--text)]">
              {quest.problem_name}
            </h2>
          </div>

          <a
            href={quest.problem_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Open CF
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="ed-subtle mt-3 rounded-xl px-3 py-2.5">
          {tagsUnlocked ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[var(--success)]">
                <Eye className="h-3.5 w-3.5" />
                Tags
              </span>
              {quest.tags.length > 0 ? (
                quest.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
                  >
                    <Tag className="h-2.5 w-2.5 text-[var(--accent)]" />
                    {tag}
                  </span>
                ))
              ) : (
                <span className="text-xs text-[var(--text-soft)]">No tags listed</span>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--warn)]">
                <EyeOff className="h-3.5 w-3.5" />
                Tags hidden during Focus Mode
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                <Lock className="h-3 w-3" />
                {formatClock(secondsToTags)}
              </span>
            </div>
          )}
        </div>
      </div>

      {!seriousMode && activeMeme && (
        <div className="ed-card rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] text-xl">
              {activeMeme.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-block rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--accent)]">
                {activeMeme.badge}
              </span>
              <p className="mt-1 text-sm font-medium text-[var(--text)]">{activeMeme.caption}</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{activeMeme.subtext}</p>
            </div>
          </div>
        </div>
      )}

      {seriousMode && (
        <div className="ed-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
          <span>
            Status:{" "}
            <strong className="font-medium text-[var(--text)]">
              {quest.status === "solved"
                ? "Accepted"
                : quest.status === "abandoned"
                ? "Abandoned"
                : quest.stage === "focus"
                ? "Focus phase"
                : quest.stage === "hints"
                ? "Hints available"
                : "Voice Dost ready"}
            </strong>
          </span>
          <span className="font-mono text-[11px] text-[var(--text-soft)]">Serious mode</span>
        </div>
      )}

      <div className="ed-card rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
              Problem Statement &amp; Samples
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
            {saveState === "saving" && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                Saving
              </>
            )}
            {saveState === "saved" && (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                Saved
              </>
            )}
            {saveState === "error" && <span className="text-[var(--danger)]">Save failed</span>}
          </span>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-muted)]">
            Paste statement from Codeforces so AI Dost has full context
          </span>
          <textarea
            value={statement}
            onChange={(e) => onStatementChange(e.target.value)}
            placeholder="Open CF, copy the problem statement, and paste it here..."
            rows={7}
            className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-soft)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-muted)]">
              Sample Input
            </span>
            <textarea
              value={sampleInput}
              onChange={(e) => onSampleInputChange(e.target.value)}
              placeholder={"3\n1 2\n..."}
              rows={4}
              className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-muted)]">
              Sample Output
            </span>
            <textarea
              value={sampleOutput}
              onChange={(e) => onSampleOutputChange(e.target.value)}
              placeholder={"YES\nNO\n..."}
              rows={4}
              className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
