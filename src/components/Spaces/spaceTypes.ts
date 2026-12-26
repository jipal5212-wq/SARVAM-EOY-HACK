import type { StructuredCfStatement } from "@/components/Solo/soloTypes";
import type { ChatLang } from "@/lib/types";

export const FUNNY_EMOJIS = [
  "😂",
  "💀",
  "😭",
  "🤡",
  "🤯",
  "🥲",
  "🫠",
  "🔥",
  "🫡",
  "😤",
] as const;

export type FunnyEmoji = (typeof FUNNY_EMOJIS)[number];

export interface SpacePublicMember {
  userId: string;
  handle: string;
  displayName: string;
  joinedAt: string;
  passedCount: number;
  totalCases: number;
  lastRunAt: string | null;
  isSelf: boolean;
  isOwner: boolean;
  code?: string;
}

export interface SpaceTestCase {
  id: string;
  input: string;
  expected: string;
}

export interface SpaceHint {
  id: string;
  userId: string;
  level: 1 | 2 | 3;
  lang?: ChatLang;
  content: string;
  createdAt: string;
}

export interface SpaceMessage {
  id: string;
  channel: "ai" | "peer";
  userId: string;
  authorHandle: string;
  role: "user" | "assistant";
  lang: ChatLang;
  source: "text" | "voice";
  content: string;
  createdAt: string;
}

export interface SpaceReaction {
  id: string;
  userId: string;
  handle: string;
  emoji: FunnyEmoji;
  createdAt: string;
}

export interface SpaceProblemView {
  contestId: number;
  index: string;
  key: string;
  name: string;
  rating: number;
  tags: string[];
  tagsVisible: boolean;
  url: string;
  pastedStatement: string;
  structuredStatement?: StructuredCfStatement | null;
}

export interface SpaceView {
  id: string;
  code: string;
  name: string;
  ownerUserId: string;
  isOwner: boolean;
  maxMembers: number;
  memberCount: number;
  members: SpacePublicMember[];
  problem: SpaceProblemView | null;
  durationMinutes: number;
  startedAt: string | null;
  endsAt: string | null;
  serverNowMs: number;
  elapsedSeconds: number;
  elapsedMinutes: number;
  remainingSeconds: number;
  timerRunning: boolean;
  timerEnded: boolean;
  codesRevealed: boolean;
  hintsUnlocked: boolean;
  discussUnlocked: boolean;
  secondsToHints: number;
  secondsToDiscuss: number;
  testCases: SpaceTestCase[];
  editorialStatus: "idle" | "preparing" | "ready" | "error";
  editorialError: string | null;
  editorialReady: boolean;
  editorialHasStatement: boolean;
  editorialSource: "dataset" | "web_search" | "llm" | null;
  myCode: string;
  hints: SpaceHint[];
  aiMessages: SpaceMessage[];
  peerMessages: SpaceMessage[];
  reactions: SpaceReaction[];
  revision?: number;
  updatedAt: string;
}

export interface SpaceSummary {
  code: string;
  name: string;
  isOwner: boolean;
  memberCount: number;
  maxMembers: number;
  problemKey: string | null;
  problemName: string | null;
  problemRating: number | null;
  durationMinutes: number;
  startedAt: string | null;
  endsAt: string | null;
  timerEnded: boolean;
  editorialStatus: "idle" | "preparing" | "ready" | "error";
  updatedAt: string;
}

export interface TestCaseRunResult {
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

export interface RunSummaryResponse {
  results: TestCaseRunResult[];
  passedCount: number;
  gradedCount: number;
  totalCases: number;
  allPassed: boolean;
  compileError: string | null;
  engine: string;
}

export const CPP_TEMPLATE = `#include <bits/stdc++.h>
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

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
