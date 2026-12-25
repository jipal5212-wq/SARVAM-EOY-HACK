"use client";

import type { MemeCard as MemeItem, MemeCategory } from "@/lib/types";

interface MemeCardProps {
  meme: MemeItem | null | undefined;
  seriousMode?: boolean;
  compact?: boolean;
  className?: string;
}

function getCategoryTone(category: MemeCategory): { color: string; soft: string } {
  if (category === "accepted" || category === "early_bonus") {
    return { color: "var(--success)", soft: "var(--success-soft)" };
  }
  if (category === "wrong_answer" || category === "streak_lost") {
    return { color: "var(--danger)", soft: "var(--danger-soft)" };
  }
  if (category === "hint_unlocked") {
    return { color: "var(--warn)", soft: "var(--warn-soft)" };
  }
  return { color: "var(--accent)", soft: "var(--accent-soft)" };
}

function MoodIllustration({ category, color, soft }: { category: MemeCategory; color: string; soft: string }) {
  if (category === "accepted" || category === "early_bonus") {
    return (
      <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
        <path d="M19 33L28 42L45 22" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (category === "wrong_answer" || category === "streak_lost") {
    return (
      <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
        <path d="M21 21L43 43M43 21L21 43" stroke={color} strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (category === "voice_unlocked") {
    return (
      <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
        <rect x="26" y="16" width="12" height="22" rx="6" stroke={color} strokeWidth="2.8" />
        <path d="M19 32C19 39.2 24.8 45 32 45C39.2 45 45 39.2 45 32" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M32 45V50M26 50H38" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (category === "hint_unlocked") {
    return (
      <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
        <path d="M32 16C25.2 16 20 21.2 20 28C20 32.5 22.4 36.2 26 38.2V43H38V38.2C41.6 36.2 44 32.5 44 28C44 21.2 38.8 16 32 16Z" stroke={color} strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M26 48H38" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (category === "abandoned") {
    return (
      <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
        <path d="M21 16V48" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M21 18H43L38 26L43 34H21" stroke={color} strokeWidth="2.8" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" fill="none" className="h-11 w-11 shrink-0" aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="14" fill={soft} stroke="var(--border)" strokeWidth="1.5" />
      <circle cx="32" cy="34" r="14" stroke={color} strokeWidth="2.8" />
      <path d="M32 25V34L38 38" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M27 15H37" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function MemeCard({ meme, seriousMode = false, compact = false, className = "" }: MemeCardProps) {
  if (seriousMode || !meme) return null;

  const tone = getCategoryTone(meme.category);

  return (
    <div
      className={`ed-card rounded-2xl ${compact ? "p-3.5" : "p-4 sm:p-5"} ${className}`}
    >
      <div className="flex items-center gap-3.5">
        <div className="relative">
          <MoodIllustration category={meme.category} color={tone.color} soft={tone.soft} />
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-xs">
            {meme.emoji}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
              style={{
                backgroundColor: tone.soft,
                color: tone.color,
              }}
            >
              {meme.badge}
            </span>
          </div>
          <p className={`font-semibold leading-snug text-[var(--text)] ${compact ? "text-sm" : "text-base sm:text-lg"}`}>
            {meme.caption}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{meme.subtext}</p>
        </div>
      </div>
    </div>
  );
}
