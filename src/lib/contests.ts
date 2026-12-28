import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { fetchCfStatementFromDataset, type StructuredCfStatement } from "./cf-dataset";
import { buildProblemUrl, lookupProblemById } from "./codeforces";
import { getDataDir } from "./data-dir";
import { isKvConfigured, kvDel, kvGetJson, kvSAdd, kvSetJson, kvSMembers, kvSRem } from "./kv-store";
import { fetchCfStatementWithSarvamWeb } from "./sarvam-statement-search";
import { DEFAULT_CPP_TEMPLATE, parseProblemInput, type SpaceTestCase } from "./spaces";
import type { CfProblem } from "./types";

export const MAX_CONTEST_PROBLEMS = 6;
export const MIN_CONTEST_PROBLEMS = 1;
export const MAX_CONTEST_MEMBERS = 10;
export const DEFAULT_CONTEST_DURATION_MINUTES = 120;
export const MIN_CONTEST_DURATION_MINUTES = 10;
export const MAX_CONTEST_DURATION_MINUTES = 300;
export const CONTEST_LABELS = ["A", "B", "C", "D", "E", "F"] as const;
export const CONTEST_IDLE_TTL_MS = 6 * 60 * 60_000;
export const CONTEST_POST_END_TTL_MS = 2 * 60 * 60_000;
export const CONTEST_POST_END_HOST_IDLE_MS = 30 * 60_000;
const CONTEST_HOST_TOUCH_MS = 60_000;

export type ContestPhase = "lobby" | "running" | "ended";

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
  testCases: SpaceTestCase[];
}

export interface ContestSubmission {
  code: string;
  submittedAt: string;
  solveSeconds: number;
  submitCount: number;
  lastRunPassed: number;
  lastRunTotal: number;
}

export interface ContestRunStat {
  passed: number;
  total: number;
  lastRunAt: string;
}

export interface ContestMember {
  userId: string;
  handle: string;
  displayName: string;
  joinedAt: string;
  drafts: Record<string, string>;
  submissions: Record<string, ContestSubmission>;
  runStats: Record<string, ContestRunStat>;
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

export interface ContestRecord {
  code: string;
  name: string;
  hostUserId: string;
  hostHandle: string;
  durationMinutes: number;
  createdAt: string;
  startedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  hostLastSeenAt?: string | null;
  problems: ContestProblem[];
  members: ContestMember[];
  revision: number;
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

export type ContestMutationResult =
  | { ok: true; record: ContestRecord }
  | { ok: false; status: number; error: string };

const CONTEST_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CONTEST_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const KV_CONTEST_PREFIX = "fcp:contest:";
const KV_CONTEST_INDEX = "fcp:contest-index";
const CONTESTS_DIR = path.join(getDataDir(), "contests");

let contestLock: Promise<unknown> = Promise.resolve();

function withContestLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = contestLock.then(fn, fn);
  contestLock = next.catch(() => undefined);
  return next;
}

function generateContestCode(): string {
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += CONTEST_ALPHABET[crypto.randomInt(0, CONTEST_ALPHABET.length)];
  }
  return out;
}

export function extractContestCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const pathMatch = trimmed.match(/\/contests\/([A-Za-z0-9]{6})(?:[/?#]|$)/i);
  if (pathMatch) {
    const candidate = pathMatch[1].toUpperCase();
    return CONTEST_CODE_RE.test(candidate) ? candidate : null;
  }
  const queryMatch = trimmed.match(/[?&]code=([A-Za-z0-9]{6})(?:[&#]|$)/i);
  if (queryMatch) {
    const candidate = queryMatch[1].toUpperCase();
    return CONTEST_CODE_RE.test(candidate) ? candidate : null;
  }
  const upper = trimmed.toUpperCase();
  return CONTEST_CODE_RE.test(upper) ? upper : null;
}

function normalizeCodeParam(code: string): string | null {
  const upper = code.trim().toUpperCase();
  return CONTEST_CODE_RE.test(upper) ? upper : null;
}

function contestFilePath(code: string): string {
  return path.join(CONTESTS_DIR, `${code}.json`);
}

function getEffectiveEndsMs(record: ContestRecord): number | null {
  if (record.endsAt) {
    const parsed = Date.parse(record.endsAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (record.startedAt) {
    const startedMs = Date.parse(record.startedAt);
    if (Number.isFinite(startedMs)) {
      return startedMs + record.durationMinutes * 60_000;
    }
  }
  return null;
}

export function computeContestPhase(record: ContestRecord, nowMs: number = Date.now()): ContestPhase {
  if (record.endedAt) {
    return "ended";
  }
  if (record.startedAt && record.endsAt) {
    const endsMs = Date.parse(record.endsAt);
    if (Number.isFinite(endsMs) && nowMs >= endsMs) {
      return "ended";
    }
  }
  if (record.startedAt) {
    return "running";
  }
  return "lobby";
}

function getPostEndExpireMs(record: ContestRecord): number | null {
  let endRefMs: number | null = null;
  if (record.endedAt) {
    const endedMs = Date.parse(record.endedAt);
    if (Number.isFinite(endedMs)) endRefMs = endedMs;
  } else {
    endRefMs = getEffectiveEndsMs(record);
  }
  if (endRefMs === null) return null;
  const hardMaxMs = endRefMs + CONTEST_POST_END_TTL_MS;
  const seenParsed = record.hostLastSeenAt ? Date.parse(record.hostLastSeenAt) : NaN;
  const effectiveHostSeenMs = Number.isFinite(seenParsed)
    ? Math.max(endRefMs, seenParsed)
    : endRefMs;
  const hostIdleExpireMs = effectiveHostSeenMs + CONTEST_POST_END_HOST_IDLE_MS;
  return Math.min(hardMaxMs, hostIdleExpireMs);
}

function isContestExpired(record: ContestRecord, nowMs: number): boolean {
  const postEndExpireMs = getPostEndExpireMs(record);
  if (postEndExpireMs !== null) {
    return nowMs >= postEndExpireMs;
  }
  const createdMs = Date.parse(record.createdAt);
  if (Number.isFinite(createdMs) && nowMs >= createdMs + CONTEST_IDLE_TTL_MS) {
    return true;
  }
  return false;
}

function computeKvTtlSeconds(record: ContestRecord, nowMs: number = Date.now()): number {
  const postEndExpireMs = getPostEndExpireMs(record);
  let expireAtMs: number;
  if (postEndExpireMs !== null) {
    expireAtMs = postEndExpireMs;
  } else {
    const createdMs = Date.parse(record.createdAt);
    expireAtMs = Number.isFinite(createdMs)
      ? createdMs + CONTEST_IDLE_TTL_MS
      : nowMs + CONTEST_IDLE_TTL_MS;
  }
  return Math.max(60, Math.ceil((expireAtMs - nowMs) / 1000));
}

function reassignProblemLabels(problems: ContestProblem[]): ContestProblem[] {
  return problems.map((p, idx) => ({
    ...p,
    label: CONTEST_LABELS[idx] ?? String.fromCharCode(65 + idx),
  }));
}

function bumpRevision(record: ContestRecord): void {
  record.revision = (record.revision ?? 0) + 1;
}

async function deleteContestStorage(code: string): Promise<void> {
  const ops: Array<Promise<unknown>> = [];
  if (isKvConfigured()) {
    ops.push(kvDel(`${KV_CONTEST_PREFIX}${code}`).catch(() => undefined));
    ops.push(kvSRem(KV_CONTEST_INDEX, code).catch(() => undefined));
  }
  ops.push(
    fs.unlink(contestFilePath(code)).catch((err: NodeJS.ErrnoException) => {
      if (err?.code !== "ENOENT" && !isKvConfigured()) {
        console.error("Contest unlink warning:", err.message);
      }
    })
  );
  await Promise.all(ops);
}

async function readContestRaw(code: string): Promise<ContestRecord | null> {
  if (isKvConfigured()) {
    const record = await kvGetJson<ContestRecord>(`${KV_CONTEST_PREFIX}${code}`);
    if (!record) {
      await kvSRem(KV_CONTEST_INDEX, code).catch(() => undefined);
      return null;
    }
    return record;
  }
  try {
    const raw = await fs.readFile(contestFilePath(code), "utf8");
    const parsed = JSON.parse(raw) as ContestRecord;
    if (!parsed || typeof parsed.code !== "string") {
      return null;
    }
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("Contest read warning:", err instanceof Error ? err.message : err);
    }
    return null;
  }
}

async function writeContestRaw(record: ContestRecord): Promise<void> {
  if (isKvConfigured()) {
    const ttlSeconds = computeKvTtlSeconds(record, Date.now());
    await Promise.all([
      kvSetJson(`${KV_CONTEST_PREFIX}${record.code}`, record, ttlSeconds),
      kvSAdd(KV_CONTEST_INDEX, record.code),
    ]);
    return;
  }
  await fs.mkdir(CONTESTS_DIR, { recursive: true });
  const target = contestFilePath(record.code);
  const temp = path.join(CONTESTS_DIR, `${record.code}.${crypto.randomUUID()}.tmp`);
  await fs.writeFile(temp, JSON.stringify(record), "utf8");
  await fs.rename(temp, target);
}

async function listStoredContestCodes(): Promise<string[]> {
  if (isKvConfigured()) {
    const codes = await kvSMembers(KV_CONTEST_INDEX);
    return codes
      .map((c) => c.trim().toUpperCase())
      .filter((c) => CONTEST_CODE_RE.test(c));
  }
  try {
    const entries = await fs.readdir(CONTESTS_DIR);
    return entries
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -5).toUpperCase())
      .filter((c) => CONTEST_CODE_RE.test(c));
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("Contest dir read warning:", err instanceof Error ? err.message : err);
    }
    return [];
  }
}

async function loadLiveContest(code: string): Promise<ContestRecord | null> {
  const record = await readContestRaw(code);
  if (!record) return null;
  const nowMs = Date.now();
  if (isContestExpired(record, nowMs)) {
    await deleteContestStorage(code);
    return null;
  }
  if (!record.endedAt && record.startedAt && record.endsAt) {
    const endsMs = Date.parse(record.endsAt);
    if (Number.isFinite(endsMs) && nowMs >= endsMs) {
      record.endedAt = record.endsAt;
      bumpRevision(record);
      await writeContestRaw(record);
    }
  }
  return record;
}

export async function getContestByCode(code: string): Promise<ContestRecord | null> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) return null;
  return withContestLock(() => loadLiveContest(normalized));
}

export async function touchContestHostSeen(
  code: string,
  actorId: string
): Promise<ContestRecord | null> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) return null;
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) return null;
    if (record.hostUserId !== actorId) return record;
    const nowMs = Date.now();
    const lastMs = record.hostLastSeenAt ? Date.parse(record.hostLastSeenAt) : NaN;
    if (Number.isFinite(lastMs) && nowMs - lastMs < CONTEST_HOST_TOUCH_MS) {
      return record;
    }
    record.hostLastSeenAt = new Date(nowMs).toISOString();
    await writeContestRaw(record);
    return record;
  });
}

export async function listContestsForUser(userId: string): Promise<ContestSummary[]> {
  return withContestLock(async () => {
    const codes = await listStoredContestCodes();
    if (codes.length === 0) return [];
    const records = await Promise.all(codes.map((c) => loadLiveContest(c)));
    const nowMs = Date.now();
    const summaries: ContestSummary[] = [];
    for (const record of records) {
      if (!record) continue;
      if (!record.members.some((m) => m.userId === userId)) continue;
      const phase = computeContestPhase(record, nowMs);
      const endsMs = getEffectiveEndsMs(record);
      const remainingSeconds =
        phase === "ended"
          ? 0
          : phase === "running" && endsMs !== null
            ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000))
            : record.durationMinutes * 60;
      summaries.push({
        code: record.code,
        name: record.name,
        phase,
        isHost: record.hostUserId === userId,
        hostHandle: record.hostHandle,
        memberCount: record.members.length,
        maxMembers: MAX_CONTEST_MEMBERS,
        problemCount: record.problems.length,
        durationMinutes: record.durationMinutes,
        remainingSeconds,
        createdAt: record.createdAt,
        startedAt: record.startedAt,
        endsAt: record.endsAt,
      });
    }
    summaries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return summaries;
  });
}

export function toContestView(record: ContestRecord, viewerUserId: string): ContestView {
  const nowMs = Date.now();
  const phase = computeContestPhase(record, nowMs);
  const startedMs = record.startedAt ? Date.parse(record.startedAt) : null;
  const endsMs = getEffectiveEndsMs(record);
  const endedMs = record.endedAt
    ? Date.parse(record.endedAt)
    : phase === "ended" && endsMs !== null
      ? endsMs
      : null;

  const elapsedSeconds =
    phase === "lobby" || startedMs === null || !Number.isFinite(startedMs)
      ? 0
      : phase === "ended" && endedMs !== null && Number.isFinite(endedMs)
        ? Math.max(0, Math.min(record.durationMinutes * 60, Math.floor((endedMs - startedMs) / 1000)))
        : Math.max(0, Math.floor((nowMs - startedMs) / 1000));

  const remainingSeconds =
    phase === "ended"
      ? 0
      : phase === "running" && endsMs !== null
        ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000))
        : record.durationMinutes * 60;

  const problems: ContestProblem[] = reassignProblemLabels(record.problems).map((p) => ({
    ...p,
    tags: phase === "ended" ? [...p.tags] : [],
    structuredStatement: p.structuredStatement,
    testCases: p.testCases.map((tc) => ({ ...tc })),
  }));

  const viewer = record.members.find((m) => m.userId === viewerUserId) ?? null;

  const members: ContestPublicMember[] = record.members
    .map((member) => {
      const isMe = member.userId === viewerUserId;
      const problemStatus: Record<string, ContestProblemStatus> = {};
      let solvedCount = 0;
      let totalSolveSeconds = 0;

      for (const p of problems) {
        const sub = member.submissions[p.key];
        const stat = member.runStats[p.key];
        if (sub) {
          solvedCount += 1;
          totalSolveSeconds += sub.solveSeconds;
        }
        const canSeeCode = phase === "ended" || isMe;
        problemStatus[p.key] = {
          submitted: Boolean(sub),
          solveSeconds: sub ? sub.solveSeconds : null,
          submitCount: sub ? sub.submitCount : 0,
          lastRunPassed: stat ? stat.passed : sub ? sub.lastRunPassed : 0,
          lastRunTotal: stat ? stat.total : sub ? sub.lastRunTotal : 0,
          submittedAt: sub ? sub.submittedAt : null,
          code: canSeeCode && sub ? sub.code : null,
        };
      }

      return {
        userId: member.userId,
        handle: member.handle,
        displayName: member.displayName,
        isHost: member.userId === record.hostUserId,
        isMe,
        joinedAt: member.joinedAt,
        solvedCount,
        totalSolveSeconds,
        problemStatus,
      };
    })
    .sort((a, b) => {
      if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
      if (a.totalSolveSeconds !== b.totalSolveSeconds) {
        return a.totalSolveSeconds - b.totalSolveSeconds;
      }
      return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
    });

  const myDrafts: Record<string, string> = {};
  const mySubmissions: Record<string, ContestSubmission> = {};
  if (viewer) {
    for (const p of problems) {
      myDrafts[p.key] = viewer.drafts[p.key] ?? DEFAULT_CPP_TEMPLATE;
    }
    for (const [k, v] of Object.entries(viewer.submissions)) {
      mySubmissions[k] = { ...v };
    }
  }

  return {
    code: record.code,
    name: record.name,
    phase,
    maxMembers: MAX_CONTEST_MEMBERS,
    maxProblems: MAX_CONTEST_PROBLEMS,
    isHost: record.hostUserId === viewerUserId,
    myUserId: viewerUserId,
    myHandle: viewer?.handle ?? "",
    hostUserId: record.hostUserId,
    hostHandle: record.hostHandle,
    durationMinutes: record.durationMinutes,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    endsAt: record.endsAt,
    endedAt:
      record.endedAt ??
      (phase === "ended" && endsMs !== null ? new Date(endsMs).toISOString() : null),
    serverNow: new Date(nowMs).toISOString(),
    remainingSeconds,
    elapsedSeconds,
    problems,
    myDrafts,
    mySubmissions,
    members,
    revision: record.revision ?? 0,
  };
}

export async function resolveContestProblemInput(raw: string): Promise<ContestProblem> {
  const parsed = parseProblemInput(raw);
  if (!parsed) {
    throw new Error(
      `Invalid problem "${raw.trim()}". Enter a Codeforces ID (e.g. 1750C) or URL.`
    );
  }

  const cfPromise = lookupProblemById(parsed.contestId, parsed.index);
  const titlePromise = cfPromise.then((p) => p?.name ?? null).catch(() => null);
  const [cfRes, dsRes] = await Promise.allSettled([
    cfPromise,
    fetchCfStatementFromDataset(parsed.contestId, parsed.index, titlePromise),
  ]);

  let cfProblem: CfProblem | null = cfRes.status === "fulfilled" ? cfRes.value : null;
  let dataset = dsRes.status === "fulfilled" ? dsRes.value : null;

  if (!cfProblem && dataset) {
    cfProblem = {
      contestId: parsed.contestId,
      index: parsed.index,
      name: dataset.statement.title || parsed.key,
      rating: 800,
      tags: [],
      key: parsed.key,
      url: buildProblemUrl(parsed.contestId, parsed.index),
    };
  }

  if (!cfProblem) {
    if (cfRes.status === "rejected" && dsRes.status === "rejected") {
      const detail = cfRes.reason instanceof Error ? cfRes.reason.message : "unknown error";
      throw new Error(`Could not verify ${parsed.key} on Codeforces: ${detail}`);
    }
    throw new Error(`Problem ${parsed.key} was not found on Codeforces.`);
  }

  if (cfProblem && !dataset) {
    dataset = await fetchCfStatementWithSarvamWeb({
      contestId: cfProblem.contestId,
      index: cfProblem.index,
      key: cfProblem.key,
      name: cfProblem.name,
      url: cfProblem.url || buildProblemUrl(cfProblem.contestId, cfProblem.index),
    }).catch(() => null);
  }

  const structuredStatement: StructuredCfStatement | null = dataset?.statement ?? null;

  const examples = structuredStatement?.examples ?? [];
  const testCases: SpaceTestCase[] =
    examples.length > 0
      ? examples.map((ex) => ({
          id: crypto.randomUUID(),
          input: ex.input,
          expected: ex.output,
        }))
      : [{ id: crypto.randomUUID(), input: "", expected: "" }];

  return {
    label: CONTEST_LABELS[0],
    contestId: cfProblem.contestId,
    index: cfProblem.index,
    key: cfProblem.key,
    name: cfProblem.name,
    rating: cfProblem.rating ?? 0,
    tags: Array.isArray(cfProblem.tags) ? cfProblem.tags : [],
    url: cfProblem.url || buildProblemUrl(cfProblem.contestId, cfProblem.index),
    pastedStatement: "",
    structuredStatement,
    testCases,
  };
}

export async function createContest(input: {
  name: string;
  hostUserId: string;
  hostName: string;
  durationMinutes: number;
  problems: ContestProblem[];
}): Promise<ContestRecord> {
  const safeDuration = Math.min(
    MAX_CONTEST_DURATION_MINUTES,
    Math.max(MIN_CONTEST_DURATION_MINUTES, Math.round(input.durationMinutes))
  );
  const cleanHost = input.hostName.trim().slice(0, 32) || "Host";
  const hostHandle = cleanHost.slice(0, 24) || "Host";
  const labeled = reassignProblemLabels(input.problems.slice(0, MAX_CONTEST_PROBLEMS));

  return withContestLock(async () => {
    let code = generateContestCode();
    for (let i = 0; i < 20; i += 1) {
      const existing = await readContestRaw(code);
      if (!existing) break;
      code = generateContestCode();
    }
    const now = new Date().toISOString();
    const record: ContestRecord = {
      code,
      name: input.name.trim().slice(0, 60) || `Contest ${code}`,
      hostUserId: input.hostUserId,
      hostHandle,
      durationMinutes: safeDuration,
      createdAt: now,
      startedAt: null,
      endsAt: null,
      endedAt: null,
      hostLastSeenAt: now,
      problems: labeled,
      members: [
        {
          userId: input.hostUserId,
          handle: hostHandle,
          displayName: cleanHost,
          joinedAt: now,
          drafts: {},
          submissions: {},
          runStats: {},
        },
      ],
      revision: 1,
    };
    await writeContestRaw(record);
    return record;
  });
}

export async function joinContest(input: {
  code: string;
  userId: string;
  displayName: string;
}): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(input.code);
  if (!normalized) {
    return { ok: false, status: 400, error: "Enter a valid 6-character contest code or invite URL." };
  }
  const cleanName = input.displayName.trim().slice(0, 32) || "Coder";
  const cleanHandle = cleanName.slice(0, 24) || "Coder";

  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    const existing = record.members.find((m) => m.userId === input.userId);
    if (existing) {
      existing.displayName = cleanName;
      existing.handle = cleanHandle;
      if (record.hostUserId === input.userId) {
        record.hostHandle = cleanHandle;
      }
      bumpRevision(record);
      await writeContestRaw(record);
      return { ok: true, record };
    }
    if (record.members.length >= MAX_CONTEST_MEMBERS) {
      return {
        ok: false,
        status: 409,
        error: `This contest is full (${MAX_CONTEST_MEMBERS}/${MAX_CONTEST_MEMBERS} members).`,
      };
    }
    record.members.push({
      userId: input.userId,
      handle: cleanHandle,
      displayName: cleanName,
      joinedAt: new Date().toISOString(),
      drafts: {},
      submissions: {},
      runStats: {},
    });
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function addContestProblem(
  code: string,
  actorId: string,
  problem: ContestProblem
): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can modify problems." };
    }
    if (computeContestPhase(record) !== "lobby") {
      return { ok: false, status: 409, error: "Problems can only be edited before the contest starts." };
    }
    if (record.problems.length >= MAX_CONTEST_PROBLEMS) {
      return {
        ok: false,
        status: 409,
        error: `Maximum ${MAX_CONTEST_PROBLEMS} problems per contest.`,
      };
    }
    if (record.problems.some((p) => p.key.toUpperCase() === problem.key.toUpperCase())) {
      return { ok: false, status: 409, error: `Problem ${problem.key} is already in this contest.` };
    }
    record.problems = reassignProblemLabels([...record.problems, problem]);
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function removeContestProblem(
  code: string,
  actorId: string,
  problemKey: string
): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  const targetKey = problemKey.trim().toUpperCase();
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can modify problems." };
    }
    if (computeContestPhase(record) !== "lobby") {
      return { ok: false, status: 409, error: "Problems can only be edited before the contest starts." };
    }
    const idx = record.problems.findIndex((p) => p.key.toUpperCase() === targetKey);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Problem ${targetKey} is not in this contest.` };
    }
    if (record.problems.length <= MIN_CONTEST_PROBLEMS) {
      return { ok: false, status: 409, error: "A contest must keep at least 1 problem." };
    }
    const removedKey = record.problems[idx].key;
    record.problems = reassignProblemLabels(record.problems.filter((_, i) => i !== idx));
    for (const member of record.members) {
      delete member.drafts[removedKey];
      delete member.submissions[removedKey];
      delete member.runStats[removedKey];
    }
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function updateContestDuration(
  code: string,
  actorId: string,
  durationMinutes: number
): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  const safeDuration = Math.min(
    MAX_CONTEST_DURATION_MINUTES,
    Math.max(MIN_CONTEST_DURATION_MINUTES, Math.round(durationMinutes))
  );
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can change the duration." };
    }
    if (computeContestPhase(record) !== "lobby") {
      return { ok: false, status: 409, error: "Duration can only be changed before the contest starts." };
    }
    record.durationMinutes = safeDuration;
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function startContest(code: string, actorId: string): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can start the contest." };
    }
    if (computeContestPhase(record) !== "lobby") {
      return { ok: false, status: 409, error: "Contest has already started." };
    }
    if (record.problems.length < MIN_CONTEST_PROBLEMS) {
      return { ok: false, status: 409, error: "Add at least 1 problem before starting." };
    }
    const nowMs = Date.now();
    record.startedAt = new Date(nowMs).toISOString();
    record.endsAt = new Date(nowMs + record.durationMinutes * 60_000).toISOString();
    record.endedAt = null;
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function endContest(code: string, actorId: string): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can end the contest." };
    }
    const phase = computeContestPhase(record);
    if (phase !== "running") {
      return { ok: false, status: 409, error: "Only a running contest can be ended." };
    }
    record.endedAt = new Date().toISOString();
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function closeContest(
  code: string,
  actorId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  return withContestLock(async () => {
    const record = await readContestRaw(normalized);
    if (!record) {
      await deleteContestStorage(normalized);
      return { ok: false, status: 404, error: "Contest not found." };
    }
    if (record.hostUserId !== actorId) {
      return { ok: false, status: 403, error: "Only the contest host can close this contest." };
    }
    await deleteContestStorage(normalized);
    return { ok: true };
  });
}

export async function saveContestDraft(
  code: string,
  actorId: string,
  problemKey: string,
  sourceCode: string
): Promise<{ ok: true; updatedAt: string } | { ok: false; status: number; error: string }> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  const targetKey = problemKey.trim().toUpperCase();
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    const member = record.members.find((m) => m.userId === actorId);
    if (!member) {
      return { ok: false, status: 403, error: "Join this contest before saving code." };
    }
    const problem = record.problems.find((p) => p.key.toUpperCase() === targetKey);
    if (!problem) {
      return { ok: false, status: 404, error: "Problem not found in this contest." };
    }
    member.drafts[problem.key] = sourceCode;
    await writeContestRaw(record);
    return { ok: true, updatedAt: new Date().toISOString() };
  });
}

export async function updateContestStatement(
  code: string,
  actorId: string,
  problemKey: string,
  pastedStatement: string,
  extractedTests?: SpaceTestCase[]
): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  const targetKey = problemKey.trim().toUpperCase();
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (!record.members.some((m) => m.userId === actorId)) {
      return { ok: false, status: 403, error: "Join this contest before updating statements." };
    }
    const problem = record.problems.find((p) => p.key.toUpperCase() === targetKey);
    if (!problem) {
      return { ok: false, status: 404, error: "Problem not found in this contest." };
    }
    problem.pastedStatement = pastedStatement;
    if (extractedTests && extractedTests.length > 0) {
      const hasRealCase = problem.testCases.some(
        (tc) => tc.input.trim().length > 0 || tc.expected.trim().length > 0
      );
      if (!hasRealCase) {
        problem.testCases = extractedTests.map((tc) => ({
          id: crypto.randomUUID(),
          input: tc.input,
          expected: tc.expected,
        }));
      }
    }
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function recordContestRunStats(
  code: string,
  actorId: string,
  problemKey: string,
  sourceCode: string,
  passed: number,
  total: number
): Promise<void> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) return;
  const targetKey = problemKey.trim().toUpperCase();
  await withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) return;
    const member = record.members.find((m) => m.userId === actorId);
    if (!member) return;
    const problem = record.problems.find((p) => p.key.toUpperCase() === targetKey);
    if (!problem) return;
    member.drafts[problem.key] = sourceCode;
    member.runStats[problem.key] = {
      passed,
      total,
      lastRunAt: new Date().toISOString(),
    };
    bumpRevision(record);
    await writeContestRaw(record);
  });
}

export async function submitContestProblem(
  code: string,
  actorId: string,
  problemKey: string,
  sourceCode: string
): Promise<ContestMutationResult> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  const targetKey = problemKey.trim().toUpperCase();
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    const member = record.members.find((m) => m.userId === actorId);
    if (!member) {
      return { ok: false, status: 403, error: "Join this contest before submitting." };
    }
    const nowMs = Date.now();
    const phase = computeContestPhase(record, nowMs);
    if (phase !== "running") {
      return {
        ok: false,
        status: 409,
        error:
          phase === "lobby"
            ? "Submissions open once the host starts the contest."
            : "This contest has ended. Submissions are locked.",
      };
    }
    const problem = record.problems.find((p) => p.key.toUpperCase() === targetKey);
    if (!problem) {
      return { ok: false, status: 404, error: "Problem not found in this contest." };
    }
    const startedMs = record.startedAt ? Date.parse(record.startedAt) : nowMs;
    const solveSeconds = Math.max(
      0,
      Math.floor((nowMs - (Number.isFinite(startedMs) ? startedMs : nowMs)) / 1000)
    );
    const prev = member.submissions[problem.key];
    const stat = member.runStats[problem.key];
    member.drafts[problem.key] = sourceCode;
    member.submissions[problem.key] = {
      code: sourceCode,
      submittedAt: new Date(nowMs).toISOString(),
      solveSeconds,
      submitCount: (prev?.submitCount ?? 0) + 1,
      lastRunPassed: stat ? stat.passed : prev ? prev.lastRunPassed : 0,
      lastRunTotal: stat ? stat.total : prev ? prev.lastRunTotal : 0,
    };
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true, record };
  });
}

export async function leaveContest(
  code: string,
  actorId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const normalized = normalizeCodeParam(code);
  if (!normalized) {
    return { ok: false, status: 404, error: "Contest not found." };
  }
  return withContestLock(async () => {
    const record = await loadLiveContest(normalized);
    if (!record) {
      return { ok: false, status: 404, error: "Contest not found, closed, or expired." };
    }
    if (!record.members.some((m) => m.userId === actorId)) {
      return { ok: false, status: 403, error: "You are not a member of this contest." };
    }
    if (record.hostUserId === actorId) {
      return {
        ok: false,
        status: 409,
        error: "Host cannot leave. Use Close & erase to remove this contest.",
      };
    }
    record.members = record.members.filter((m) => m.userId !== actorId);
    bumpRevision(record);
    await writeContestRaw(record);
    return { ok: true };
  });
}
