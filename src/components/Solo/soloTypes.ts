import type { ChatLang } from "@/lib/types";

export interface SoloTestCase {
  id: string;
  input: string;
  expected: string;
}

export interface SoloHint {
  id: string;
  level: 1 | 2 | 3;
  lang?: ChatLang;
  content: string;
  createdAt: string;
}

export interface SoloMessage {
  id: string;
  role: "user" | "assistant";
  lang: ChatLang;
  source: "text" | "voice";
  content: string;
  createdAt: string;
}

export interface StructuredCfStatement {
  id: string;
  contestId: number;
  index: string;
  title: string;
  timeLimit: string;
  memoryLimit: string;
  inputMode: string;
  description: string;
  inputFormat: string;
  outputFormat: string;
  examples: Array<{ input: string; output: string }>;
  note: string;
  source: "hf_dataset" | "sarvam_web";
}

export interface SoloProblemView {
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

export interface SoloSolutionView {
  summary: string;
  observations: string[];
  algorithm: string;
  complexity: string;
  pitfalls: string[];
  officialEditorial: string | null;
}

export interface SoloEditorialBrief {
  summary: string;
  observations: string[];
  algorithm: string;
  complexity: string;
  pitfalls: string[];
  hintPlan: {
    level1: string;
    level2: string;
    level3: string;
  };
  generatedAt: string;
  hasStatement: boolean;
}

export interface SoloLiveReview {
  status: "ok" | "bug" | "edge_case" | "hint";
  headline: string;
  detail: string;
  lineHint: string | null;
}

export interface SoloContextPayload {
  problem: {
    contestId: number;
    index: string;
    key: string;
    name: string;
    rating: number;
    tags: string[];
    pastedStatement: string;
    structuredStatement?: StructuredCfStatement | null;
  };
  startedAt: string | null;
  demoUnlocked: boolean;
  gaveUp: boolean;
  editorial: SoloEditorialBrief | null;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  runSummary?: string;
  visionNotes?: string;
  liveReview?: string;
}

export interface SoloView {
  problem: SoloProblemView | null;
  startedAt: string | null;
  serverNowMs: number;
  demoUnlocked: boolean;
  gaveUp: boolean;
  gaveUpAt: string | null;
  elapsedSeconds: number;
  elapsedMinutes: number;
  hintsUnlocked: boolean;
  discussUnlocked: boolean;
  secondsToHints: number;
  secondsToDiscuss: number;
  code: string;
  testCases: SoloTestCase[];
  editorialStatus: "idle" | "preparing" | "ready" | "error";
  editorialError: string | null;
  editorialReady: boolean;
  editorialHasStatement: boolean;
  editorialSource: "dataset" | "web_search" | "llm" | null;
  solution: SoloSolutionView | null;
  hints: SoloHint[];
  messages: SoloMessage[];
  updatedAt: string;
}

export interface SoloRunResultItem {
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

export interface SoloRunResponse {
  results: SoloRunResultItem[];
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
