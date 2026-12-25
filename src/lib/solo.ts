import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type { StructuredCfStatement } from "./cf-dataset";
import type { EditorialBrief } from "./sarvam";
import { DEFAULT_CPP_TEMPLATE } from "./spaces";
import type { ChatLang, CfProblem } from "./types";

export const SOLO_HINTS_UNLOCK_MINUTES = 20;
export const SOLO_DISCUSS_UNLOCK_MINUTES = 30;

export interface SoloTestCase {
  id: string;
  input: string;
  expected: string;
}

export interface SoloHint {
  id: string;
  level: 1 | 2 | 3;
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

export interface SoloProblemInfo {
  contestId: number;
  index: string;
  key: string;
  name: string;
  rating: number;
  tags: string[];
  url: string;
  pastedStatement: string;
  structuredStatement?: StructuredCfStatement | null;
}

export type SoloAgentStatus = "idle" | "preparing" | "ready" | "error";

export type SoloEditorialSource = "dataset" | "web_search" | "llm";

export interface SoloSessionRecord {
  guestId: string;
  problem: SoloProblemInfo | null;
  overview: string | null;
  startedAt: string | null;
  demoUnlocked: boolean;
  gaveUp: boolean;
  gaveUpAt: string | null;
  code: string;
  testCases: SoloTestCase[];
  editorialStatus: SoloAgentStatus;
  editorialError: string | null;
  editorial: EditorialBrief | null;
  officialEditorial?: string | null;
  editorialSource?: SoloEditorialSource | null;
  hints: SoloHint[];
  messages: SoloMessage[];
  updatedAt: string;
}

export interface SoloSolutionView {
  summary: string;
  observations: string[];
  algorithm: string;
  complexity: string;
  pitfalls: string[];
  officialEditorial: string | null;
}

export interface SoloView {
  problem: (Omit<SoloProblemInfo, "tags"> & { tags: string[]; tagsVisible: boolean }) | null;
  overview: string | null;
  startedAt: string | null;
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
  editorialStatus: SoloAgentStatus;
  editorialError: string | null;
  editorialReady: boolean;
  editorialHasStatement: boolean;
  editorialSource: SoloEditorialSource | null;
  solution: SoloSolutionView | null;
  hints: SoloHint[];
  messages: SoloMessage[];
  updatedAt: string;
}

import { getDataDir } from "./data-dir";

interface SoloStoreData {
  sessions: SoloSessionRecord[];
}

const DATA_DIR = getDataDir();
const SOLO_PATH = path.join(DATA_DIR, "solo.json");

let writeQueue: Promise<unknown> = Promise.resolve();

function createEmptySession(guestId: string): SoloSessionRecord {
  return {
    guestId,
    problem: null,
    overview: null,
    startedAt: null,
    demoUnlocked: false,
    gaveUp: false,
    gaveUpAt: null,
    code: DEFAULT_CPP_TEMPLATE,
    testCases: [{ id: crypto.randomUUID(), input: "", expected: "" }],
    editorialStatus: "idle",
    editorialError: null,
    editorial: null,
    officialEditorial: null,
    editorialSource: null,
    hints: [],
    messages: [],
    updatedAt: new Date().toISOString(),
  };
}

async function readSoloStore(): Promise<SoloStoreData> {
  try {
    const raw = await fs.readFile(SOLO_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<SoloStoreData>;
    return { sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [] };
  } catch {
    return { sessions: [] };
  }
}

async function writeSoloStore(data: SoloStoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${SOLO_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, SOLO_PATH);
}

function mutateSolo<T>(fn: (store: SoloStoreData) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    const store = await readSoloStore();
    const result = await fn(store);
    await writeSoloStore(store);
    return result;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

function ensureSession(store: SoloStoreData, guestId: string): SoloSessionRecord {
  let session = store.sessions.find((s) => s.guestId === guestId);
  if (!session) {
    session = createEmptySession(guestId);
    store.sessions.push(session);
  }
  return session;
}

export function buildSoloStatementText(problem: SoloProblemInfo): string {
  if (problem.pastedStatement.trim()) {
    return problem.pastedStatement;
  }
  const s = problem.structuredStatement;
  if (!s) {
    return "";
  }
  return [
    s.description,
    s.inputFormat ? `Input:\n${s.inputFormat}` : "",
    s.outputFormat ? `Output:\n${s.outputFormat}` : "",
    s.examples.length > 0
      ? `Examples:\n${s.examples
          .map((ex, i) => `Example ${i + 1}\nInput:\n${ex.input}\nOutput:\n${ex.output}`)
          .join("\n\n")}`
      : "",
    s.note ? `Note:\n${s.note}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function toSoloView(session: SoloSessionRecord): SoloView {
  const nowMs = Date.now();
  const startedMs = session.startedAt ? Date.parse(session.startedAt) : null;
  const elapsedSeconds =
    startedMs && Number.isFinite(startedMs) && startedMs <= nowMs
      ? Math.floor((nowMs - startedMs) / 1000)
      : 0;
  const elapsedMinutes = elapsedSeconds / 60;
  const hintsUnlockSec = SOLO_HINTS_UNLOCK_MINUTES * 60;
  const discussUnlockSec = SOLO_DISCUSS_UNLOCK_MINUTES * 60;
  const gaveUp = Boolean(session.gaveUp);
  const hintsUnlocked =
    gaveUp || session.demoUnlocked || (Boolean(session.startedAt) && elapsedSeconds >= hintsUnlockSec);
  const discussUnlocked =
    gaveUp || session.demoUnlocked || (Boolean(session.startedAt) && elapsedSeconds >= discussUnlockSec);

  const solution: SoloSolutionView | null =
    gaveUp && (session.editorial || session.officialEditorial)
      ? {
          summary: session.editorial?.summary ?? "",
          observations: session.editorial?.observations ?? [],
          algorithm: session.editorial?.algorithm ?? "",
          complexity: session.editorial?.complexity ?? "",
          pitfalls: session.editorial?.pitfalls ?? [],
          officialEditorial: session.officialEditorial ?? null,
        }
      : null;

  return {
    problem: session.problem
      ? {
          ...session.problem,
          tags: hintsUnlocked ? session.problem.tags : [],
          tagsVisible: hintsUnlocked,
        }
      : null,
    overview: session.overview,
    startedAt: session.startedAt,
    demoUnlocked: session.demoUnlocked,
    gaveUp,
    gaveUpAt: session.gaveUpAt ?? null,
    elapsedSeconds,
    elapsedMinutes,
    hintsUnlocked,
    discussUnlocked,
    secondsToHints:
      gaveUp || session.demoUnlocked
        ? 0
        : session.startedAt
          ? Math.max(0, hintsUnlockSec - elapsedSeconds)
          : hintsUnlockSec,
    secondsToDiscuss:
      gaveUp || session.demoUnlocked
        ? 0
        : session.startedAt
          ? Math.max(0, discussUnlockSec - elapsedSeconds)
          : discussUnlockSec,
    code: session.code || DEFAULT_CPP_TEMPLATE,
    testCases: session.testCases,
    editorialStatus: session.editorialStatus,
    editorialError: session.editorialError,
    editorialReady: session.editorialStatus === "ready" && Boolean(session.editorial),
    editorialHasStatement: Boolean(session.editorial?.hasStatement),
    editorialSource: session.editorialSource ?? null,
    solution,
    hints: session.hints,
    messages: session.messages,
    updatedAt: session.updatedAt,
  };
}

export async function getSoloSession(guestId: string): Promise<SoloSessionRecord> {
  const store = await readSoloStore();
  return store.sessions.find((s) => s.guestId === guestId) ?? createEmptySession(guestId);
}

export async function setSoloProblem(
  guestId: string,
  problem: CfProblem,
  dataset?: {
    statement: StructuredCfStatement;
    officialEditorial: string | null;
  } | null
): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    const datasetCases = dataset?.statement.examples?.map((ex, i) => ({
      id: `sample-${i + 1}-${Date.now()}`,
      input: ex.input,
      expected: ex.output,
    }));
    session.problem = {
      contestId: problem.contestId,
      index: problem.index,
      key: problem.key,
      name: problem.name,
      rating: problem.rating ?? 800,
      tags: problem.tags,
      url: problem.url,
      pastedStatement: "",
      structuredStatement: dataset?.statement ?? null,
    };
    session.overview = null;
    session.startedAt = new Date().toISOString();
    session.demoUnlocked = false;
    session.gaveUp = false;
    session.gaveUpAt = null;
    session.editorialStatus = "preparing";
    session.editorialError = null;
    session.editorial = null;
    session.officialEditorial = dataset?.officialEditorial ?? null;
    session.editorialSource = dataset?.officialEditorial ? "dataset" : null;
    session.hints = [];
    session.messages = [];
    session.testCases =
      datasetCases && datasetCases.length > 0
        ? datasetCases
        : [{ id: crypto.randomUUID(), input: "", expected: "" }];
    session.updatedAt = new Date().toISOString();
    return session;
  });
}

export async function startSoloTimer(guestId: string): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    if (!session.startedAt && session.problem) {
      session.startedAt = new Date().toISOString();
      session.updatedAt = session.startedAt;
    }
    return session;
  });
}

export async function resetSoloTimer(guestId: string): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    session.startedAt = session.problem ? new Date().toISOString() : null;
    session.demoUnlocked = false;
    session.gaveUp = false;
    session.gaveUpAt = null;
    session.hints = [];
    session.messages = [];
    session.updatedAt = new Date().toISOString();
    return session;
  });
}

export async function setSoloGaveUp(guestId: string): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    if (!session.gaveUp) {
      session.gaveUp = true;
      session.gaveUpAt = new Date().toISOString();
      session.updatedAt = session.gaveUpAt;
    }
    return session;
  });
}

export async function setSoloDemoUnlocked(
  guestId: string,
  demoUnlocked: boolean
): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    session.demoUnlocked = demoUnlocked;
    session.updatedAt = new Date().toISOString();
    return session;
  });
}

export async function updateSoloStatement(
  guestId: string,
  pastedStatement: string,
  extractedCases?: SoloTestCase[]
): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    if (session.problem) {
      session.problem.pastedStatement = pastedStatement.slice(0, 14000);
    }
    if (extractedCases && extractedCases.length > 0) {
      session.testCases = extractedCases.slice(0, 10).map((tc) => ({
        id: tc.id || crypto.randomUUID(),
        input: tc.input.slice(0, 20000),
        expected: tc.expected.slice(0, 20000),
      }));
    }
    session.updatedAt = new Date().toISOString();
    return session;
  });
}

export async function saveSoloCode(guestId: string, code: string): Promise<void> {
  await mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    session.code = code.slice(0, 60000);
    session.updatedAt = new Date().toISOString();
  });
}

export async function saveSoloTestCases(
  guestId: string,
  testCases: SoloTestCase[]
): Promise<SoloSessionRecord> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    session.testCases = testCases.slice(0, 10).map((tc) => ({
      id: tc.id || crypto.randomUUID(),
      input: tc.input.slice(0, 20000),
      expected: tc.expected.slice(0, 20000),
    }));
    session.updatedAt = new Date().toISOString();
    return session;
  });
}

export async function setSoloEditorialResult(
  guestId: string,
  problemKey: string,
  update: {
    status: SoloAgentStatus;
    editorial?: EditorialBrief | null;
    officialEditorial?: string | null;
    editorialSource?: SoloEditorialSource | null;
    overview?: string | null;
    error?: string | null;
  }
): Promise<void> {
  await mutateSolo((store) => {
    const session = store.sessions.find((s) => s.guestId === guestId);
    if (!session || session.problem?.key !== problemKey) return;
    session.editorialStatus = update.status;
    if (update.editorial !== undefined) {
      session.editorial = update.editorial;
    }
    if (update.officialEditorial !== undefined) {
      session.officialEditorial = update.officialEditorial;
    }
    if (update.editorialSource !== undefined) {
      session.editorialSource = update.editorialSource;
    }
    if (update.overview !== undefined) {
      session.overview = update.overview;
    }
    session.editorialError = update.error ?? null;
    session.updatedAt = new Date().toISOString();
  });
}

export async function saveSoloHint(
  guestId: string,
  level: 1 | 2 | 3,
  content: string
): Promise<SoloHint> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    const existing = session.hints.find((h) => h.level === level);
    if (existing) {
      existing.content = content;
      session.updatedAt = new Date().toISOString();
      return existing;
    }
    const created: SoloHint = {
      id: crypto.randomUUID(),
      level,
      content,
      createdAt: new Date().toISOString(),
    };
    session.hints.push(created);
    session.updatedAt = created.createdAt;
    return created;
  });
}

export async function addSoloMessage(
  guestId: string,
  msg: Omit<SoloMessage, "id" | "createdAt">
): Promise<SoloMessage> {
  return mutateSolo((store) => {
    const session = ensureSession(store, guestId);
    const created: SoloMessage = {
      id: crypto.randomUUID(),
      ...msg,
      content: msg.content.slice(0, 4000),
      createdAt: new Date().toISOString(),
    };
    session.messages.push(created);
    if (session.messages.length > 150) {
      session.messages = session.messages.slice(-150);
    }
    session.updatedAt = created.createdAt;
    return created;
  });
}
