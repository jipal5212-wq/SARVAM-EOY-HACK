import type { QuestRecord, QuestStage, QuestStatus, QuestView } from "./types";

export const HINTS_UNLOCK_MINUTES = 20;
export const VOICE_UNLOCK_MINUTES = 30;
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function getIstDateKey(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getPreviousIstDateKey(dayKey?: string): string {
  const baseKey = dayKey ?? getIstDateKey();
  const [y, m, d] = baseKey.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d) - 24 * 60 * 60 * 1000;
  const prev = new Date(utc);
  const year = prev.getUTCFullYear();
  const month = String(prev.getUTCMonth() + 1).padStart(2, "0");
  const day = String(prev.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getElapsedSeconds(startedAt: string, endedAt?: string | null, nowMs: number = Date.now()): number {
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs)) {
    return 0;
  }
  const endMs = endedAt ? Date.parse(endedAt) : nowMs;
  if (!Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

export function getElapsedMinutes(startedAt: string, endedAt?: string | null, nowMs: number = Date.now()): number {
  return Math.round((getElapsedSeconds(startedAt, endedAt, nowMs) / 60) * 100) / 100;
}

export function getQuestStage(elapsedMinutes: number, status: QuestStatus): QuestStage {
  if (status === "solved" || elapsedMinutes >= VOICE_UNLOCK_MINUTES) {
    return "voice";
  }
  if (elapsedMinutes >= HINTS_UNLOCK_MINUTES) {
    return "hints";
  }
  return "focus";
}

export function isEarlyBonus(solveMinutes: number): boolean {
  return solveMinutes < HINTS_UNLOCK_MINUTES;
}

export function toQuestView(quest: QuestRecord, nowMs: number = Date.now()): QuestView {
  const elapsedSeconds = getElapsedSeconds(quest.started_at, quest.ended_at, nowMs);
  const elapsedMinutes = Math.round((elapsedSeconds / 60) * 100) / 100;
  const stage = getQuestStage(elapsedMinutes, quest.status);
  const hintsUnlocked = quest.status === "solved" || elapsedMinutes >= HINTS_UNLOCK_MINUTES;
  const voiceUnlocked = quest.status === "solved" || elapsedMinutes >= VOICE_UNLOCK_MINUTES;
  const roomUnlocked = quest.status === "solved" || quest.status === "abandoned";
  const tagsVisible = hintsUnlocked || roomUnlocked;

  return {
    ...quest,
    tags: tagsVisible ? quest.tags : [],
    tags_visible: tagsVisible,
    elapsed_seconds: elapsedSeconds,
    elapsed_minutes: elapsedMinutes,
    stage,
    hints_unlocked: hintsUnlocked,
    voice_unlocked: voiceUnlocked,
    room_unlocked: roomUnlocked,
    seconds_to_hints: hintsUnlocked ? 0 : Math.max(0, HINTS_UNLOCK_MINUTES * 60 - elapsedSeconds),
    seconds_to_voice: voiceUnlocked ? 0 : Math.max(0, VOICE_UNLOCK_MINUTES * 60 - elapsedSeconds),
  };
}
