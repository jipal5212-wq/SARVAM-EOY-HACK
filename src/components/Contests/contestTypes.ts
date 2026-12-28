import type { StructuredCfStatement } from "@/components/Solo/soloTypes";

export const MAX_CONTEST_PROBLEMS = 6;
export const MIN_CONTEST_PROBLEMS = 1;
export const MAX_CONTEST_MEMBERS = 10;
export const DEFAULT_CONTEST_DURATION_MINUTES = 120;
export const MIN_CONTEST_DURATION_MINUTES = 10;
export const MAX_CONTEST_DURATION_MINUTES = 300;
export const CONTEST_DURATION_PRESETS = [60, 90, 120, 150, 180] as const;
export const DISPLAY_NAME_STORAGE_KEY = "fcp-display-name";

export type ContestPhase = "lobby" | "running" | "ended";

export interface ContestTestCase {
  id: string;
  input: string;
  expected: string;
}

export interface ContestProblem {
  label: string;
  contestId: number;
  index: string;
  key: string;
  name: string;
  rating: number;
  tags: string[];
  url: string;
  pastedStatement: string;
  structuredStatement: StructuredCfStatement | null;
  testCases: ContestTestCase[];
}

export interface ContestSubmission {
  code: string;
  submittedAt: string;
  solveSeconds: number;
  submitCount: number;
  lastRunPassed: number;
  lastRunTotal: number;
}

export interface ContestProblemStatus {
  submitted: boolean;
  solveSeconds: number | null;
  submitCount: number;
  lastRunPassed: number;
  lastRunTotal: number;
  submittedAt: string | null;
  code: string | null;
}

export interface ContestPublicMember {
  userId: string;
  handle: string;
  displayName: string;
  isHost: boolean;
  isMe: boolean;
  joinedAt: string;
  solvedCount: number;
  totalSolveSeconds: number;
  problemStatus: Record<string, ContestProblemStatus>;
}

export interface ContestSummary {
  code: string;
  name: string;
  phase: ContestPhase;
  isHost: boolean;
  hostHandle: string;
  memberCount: number;
  maxMembers: number;
  problemCount: number;
  durationMinutes: number;
  remainingSeconds: number;
  createdAt: string;
  startedAt: string | null;
  endsAt: string | null;
}

export interface ContestView {
  code: string;
  name: string;
  phase: ContestPhase;
  maxMembers: number;
  maxProblems: number;
  isHost: boolean;
  myUserId: string;
  myHandle: string;
  hostUserId: string;
  hostHandle: string;
  durationMinutes: number;
  createdAt: string;
  startedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  serverNow: string;
  remainingSeconds: number;
  elapsedSeconds: number;
  problems: ContestProblem[];
  myDrafts: Record<string, string>;
  mySubmissions: Record<string, ContestSubmission>;
  members: ContestPublicMember[];
  revision: number;
}

export interface ContestRunResultItem {
  id: string;
  index: number;
  status: string;
  statusId: number;
  ok: boolean;
  passed: boolean | null;
  stdout: string;
  stderr: string;
  compileOutput: string;
  expected: string;
  time: string | null;
  engine: string;
}

export interface ContestRunResponse {
  results: ContestRunResultItem[];
  passedCount: number;
  gradedCount: number;
  compileError: string | null;
  engine: string;
}

export const DEFAULT_CPP_TEMPLATE = `#include <bits/stdc++.h>
using namespace std;

void solve() {
    
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t = 1;
    cin >> t;
    while (t--) {
        solve();
    }
    return 0;
}
`;

export function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const rem = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(rem)}`;
}

export function formatSolveTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const rem = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function extractContestCode(raw: string): string {
  const trimmed = raw.trim();
  const pathMatch = trimmed.match(/\/contests\/([A-Za-z0-9]{4,12})/);
  if (pathMatch) {
    return pathMatch[1].toUpperCase();
  }
  return trimmed.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
}

export function contestDraftStorageKey(code: string, problemKey: string): string {
  return `fcp-contest-draft-${code.toUpperCase()}-${problemKey}`;
}

export function sortContestMembers(members: ContestPublicMember[]): ContestPublicMember[] {
  return [...members].sort((a, b) => {
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    if (a.totalSolveSeconds !== b.totalSolveSeconds) return a.totalSolveSeconds - b.totalSolveSeconds;
    return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
  });
}
