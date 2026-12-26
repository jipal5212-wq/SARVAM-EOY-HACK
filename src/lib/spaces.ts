import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type { StructuredCfStatement } from "./cf-dataset";
import { getDataDir } from "./data-dir";
import { isKvConfigured, kvDel, kvGetJson, kvSAdd, kvSetJson, kvSMembers, kvSRem } from "./kv-store";
import type { EditorialBrief } from "./sarvam";
import type { ChatLang, CfProblem } from "./types";

export const MAX_SPACE_MEMBERS = 5;
export const SPACE_HINTS_UNLOCK_MINUTES = 20;
export const SPACE_DISCUSS_UNLOCK_MINUTES = 30;
export const DEFAULT_SPACE_DURATION_MINUTES = 45;
export const MIN_SPACE_DURATION_MINUTES = 5;
export const MAX_SPACE_DURATION_MINUTES = 180;
export const SPACE_MEMBER_TIMEOUT_MS = 30 * 60_000;
export const SPACE_HEARTBEAT_FLUSH_MS = 30_000;
export const SPACE_IDLE_TTL_MS = 2 * 60 * 60_000;
export const SPACE_POST_END_TTL_MS = 60 * 60_000;
export const SPACE_MAX_REACTIONS = 10;
export const SPACE_MAX_PEER_MESSAGES = 100;
export const SPACE_MAX_AI_MESSAGES_PER_USER = 50;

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

export interface SpaceMember {
  userId: string;
  handle: string;
  displayName: string;
  joinedAt: string;
  lastSeenAt?: string;
  code: string;
  codeUpdatedAt: string;
  passedCount: number;
  totalCases: number;
  lastRunAt: string | null;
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

export interface SpaceProblemInfo {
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

export type EditorialStatus = "idle" | "preparing" | "ready" | "error";
export type SpaceEditorialSource = "dataset" | "web_search" | "llm";

export interface SpaceRecord {
  id: string;
  code: string;
  name: string;
  ownerUserId: string;
  members: SpaceMember[];
  problem: SpaceProblemInfo | null;
  durationMinutes: number;
  startedAt: string | null;
  endsAt: string | null;
  testCases: SpaceTestCase[];
  editorialStatus: EditorialStatus;
  editorialStartedAt?: string | null;
  editorialError: string | null;
  editorial: EditorialBrief | null;
  officialEditorial?: string | null;
  editorialSource?: SpaceEditorialSource | null;
  hints: SpaceHint[];
  messages: SpaceMessage[];
  reactions: SpaceReaction[];
  revision?: number;
  createdAt: string;
  updatedAt: string;
}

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

export interface SpaceView {
  id: string;
  code: string;
  name: string;
  ownerUserId: string;
  isOwner: boolean;
  maxMembers: number;
  memberCount: number;
  members: SpacePublicMember[];
  problem: (Omit<SpaceProblemInfo, "tags"> & { tags: string[]; tagsVisible: boolean }) | null;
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
  editorialStatus: EditorialStatus;
  editorialError: string | null;
  editorialReady: boolean;
  editorialHasStatement: boolean;
  editorialSource: SpaceEditorialSource | null;
  myCode: string;
  hints: SpaceHint[];
  aiMessages: SpaceMessage[];
  peerMessages: SpaceMessage[];
  reactions: SpaceReaction[];
  revision: number;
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
  editorialStatus: EditorialStatus;
  updatedAt: string;
}

interface SpacesStoreData {
  spaces: SpaceRecord[];
}

const DATA_DIR = getDataDir();
const SPACES_PATH = path.join(DATA_DIR, "spaces.json");

let writeQueue: Promise<unknown> = Promise.resolve();

function bump(space: SpaceRecord, nowIso?: string): void {
  space.revision = (space.revision ?? 0) + 1;
  space.updatedAt = nowIso ?? new Date().toISOString();
}

function capMessages(messages: SpaceMessage[]): SpaceMessage[] {
  const peer: SpaceMessage[] = [];
  const aiByUser = new Map<string, SpaceMessage[]>();
  for (const m of messages) {
    if (m.channel === "peer") {
      peer.push(m);
    } else {
      const list = aiByUser.get(m.userId) ?? [];
      list.push(m);
      aiByUser.set(m.userId, list);
    }
  }
  const kept: SpaceMessage[] = [...peer.slice(-SPACE_MAX_PEER_MESSAGES)];
  for (const list of aiByUser.values()) {
    kept.push(...list.slice(-SPACE_MAX_AI_MESSAGES_PER_USER));
  }
  kept.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return kept;
}

const KV_SPACES_INDEX = "fcp:spaces:index";
const KV_SPACE_PREFIX = "fcp:space:";
const KV_SPACE_TTL_SECONDS = 3 * 60 * 60;

async function readSpacesStore(): Promise<SpacesStoreData> {
  if (isKvConfigured()) {
    try {
      const codes = await kvSMembers(KV_SPACES_INDEX);
      if (codes.length === 0) return { spaces: [] };
      const rows = await Promise.all(
        codes.map(async (c) => ({
          code: c,
          space: await kvGetJson<SpaceRecord>(`${KV_SPACE_PREFIX}${c}`),
        }))
      );
      const spaces: SpaceRecord[] = [];
      for (const row of rows) {
        if (row.space) {
          spaces.push(row.space);
        } else {
          await kvSRem(KV_SPACES_INDEX, row.code).catch(() => undefined);
        }
      }
      return { spaces };
    } catch (err) {
      console.error("Spaces KV read warning:", err instanceof Error ? err.message : err);
      return { spaces: [] };
    }
  }
  try {
    const raw = await fs.readFile(SPACES_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<SpacesStoreData>;
    return { spaces: Array.isArray(parsed.spaces) ? parsed.spaces : [] };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("Spaces store read warning:", err instanceof Error ? err.message : err);
    }
    return { spaces: [] };
  }
}

async function writeSpacesStore(
  data: SpacesStoreData,
  prevCodes?: Set<string>,
  prevSnapshots?: Map<string, string>
): Promise<void> {
  if (isKvConfigured()) {
    const nextCodes = new Set(data.spaces.map((s) => s.code));
    const ops: Array<Promise<void>> = [];
    for (const s of data.spaces) {
      const serialized = JSON.stringify(s);
      if (prevSnapshots && prevSnapshots.get(s.code) === serialized) {
        continue;
      }
      const endsMs = getSpaceEndsMs(s);
      const ttlSec = endsMs
        ? Math.max(300, Math.ceil((endsMs + SPACE_POST_END_TTL_MS - Date.now()) / 1000))
        : KV_SPACE_TTL_SECONDS;
      ops.push(kvSetJson(`${KV_SPACE_PREFIX}${s.code}`, s, ttlSec));
      if (!prevCodes?.has(s.code)) {
        ops.push(kvSAdd(KV_SPACES_INDEX, s.code));
      }
    }
    if (prevCodes) {
      for (const oldCode of prevCodes) {
        if (!nextCodes.has(oldCode)) {
          ops.push(kvDel(`${KV_SPACE_PREFIX}${oldCode}`));
          ops.push(kvSRem(KV_SPACES_INDEX, oldCode));
        }
      }
    }
    await Promise.all(ops);
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${SPACES_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data), "utf8");
  await fs.rename(tempPath, SPACES_PATH);
}

function getSpaceEndsMs(space: SpaceRecord): number | null {
  if (space.endsAt) {
    const parsed = Date.parse(space.endsAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (space.startedAt) {
    const startMs = Date.parse(space.startedAt);
    const dur = space.durationMinutes || DEFAULT_SPACE_DURATION_MINUTES;
    if (Number.isFinite(startMs)) return startMs + dur * 60 * 1000;
  }
  return null;
}

function pruneStore(store: SpacesStoreData, nowMs: number): boolean {
  let dirty = false;
  const kept: SpaceRecord[] = [];
  for (const space of store.spaces) {
    const endsMs = getSpaceEndsMs(space);
    const updatedMs = Date.parse(space.updatedAt);
    const expired = endsMs
      ? nowMs >= endsMs + SPACE_POST_END_TTL_MS
      : Number.isFinite(updatedMs) && nowMs - updatedMs >= SPACE_IDLE_TTL_MS;
    if (expired) {
      dirty = true;
      continue;
    }

    const beforeCount = space.members.length;
    space.members = space.members.filter((m) => {
      const seenMs = Date.parse(m.lastSeenAt ?? m.joinedAt);
      if (!Number.isFinite(seenMs)) return true;
      return nowMs - seenMs <= SPACE_MEMBER_TIMEOUT_MS;
    });
    if (space.members.length !== beforeCount) {
      dirty = true;
      if (space.members.length === 0) {
        continue;
      }
      if (!space.members.some((m) => m.userId === space.ownerUserId)) {
        space.ownerUserId = space.members[0].userId;
      }
      bump(space, new Date(nowMs).toISOString());
    }
    kept.push(space);
  }
  if (kept.length !== store.spaces.length) {
    store.spaces = kept;
    dirty = true;
  }
  return dirty;
}

function mutateSpaces<T>(fn: (store: SpacesStoreData) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    const store = await readSpacesStore();
    const prevCodes = isKvConfigured() ? new Set(store.spaces.map((s) => s.code)) : undefined;
    const prevSnapshots = isKvConfigured()
      ? new Map(store.spaces.map((s) => [s.code, JSON.stringify(s)]))
      : undefined;
    pruneStore(store, Date.now());
    const result = await fn(store);
    await writeSpacesStore(store, prevCodes, prevSnapshots);
    return result;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

function generateSpaceCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

export function parseProblemInput(
  raw: string
): { contestId: number; index: string; key: string } | null {
  const cleaned = raw.trim();
  if (!cleaned) {
    return null;
  }

  const urlMatch = cleaned.match(
    /codeforces\.com\/(?:problemset\/problem|contest)\/(\d+)\/(?:problem\/)?([A-Za-z]\d{0,2})/i
  );
  if (urlMatch) {
    const contestId = Number(urlMatch[1]);
    const index = urlMatch[2].toUpperCase();
    return { contestId, index, key: `${contestId}${index}` };
  }

  const compactMatch = cleaned.match(/^(?:CF\s*)?(\d+)\s*[\/\-:\s]?\s*([A-Za-z]\d{0,2})$/i);
  if (compactMatch) {
    const contestId = Number(compactMatch[1]);
    const index = compactMatch[2].toUpperCase();
    return { contestId, index, key: `${contestId}${index}` };
  }

  return null;
}

export function buildSpaceStatementText(problem: SpaceProblemInfo): string {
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

export function toSpaceView(space: SpaceRecord, viewerUserId: string): SpaceView {
  const nowMs = Date.now();
  const durationMinutes =
    typeof space.durationMinutes === "number" && Number.isFinite(space.durationMinutes)
      ? space.durationMinutes
      : DEFAULT_SPACE_DURATION_MINUTES;
  const startedMs = space.startedAt ? Date.parse(space.startedAt) : null;
  const endsMs = getSpaceEndsMs(space);
  const elapsedSeconds =
    startedMs && Number.isFinite(startedMs) && startedMs <= nowMs
      ? Math.floor((nowMs - startedMs) / 1000)
      : 0;
  const elapsedMinutes = elapsedSeconds / 60;
  const remainingSeconds = endsMs
    ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000))
    : durationMinutes * 60;
  const timerEnded = Boolean(endsMs && nowMs >= endsMs);
  const timerRunning = Boolean(startedMs && endsMs && nowMs < endsMs);
  const codesRevealed = timerEnded;

  const hintsUnlockSec = SPACE_HINTS_UNLOCK_MINUTES * 60;
  const discussUnlockSec = SPACE_DISCUSS_UNLOCK_MINUTES * 60;
  const hintsUnlocked = timerEnded || (Boolean(space.startedAt) && elapsedSeconds >= hintsUnlockSec);
  const discussUnlocked =
    timerEnded || (Boolean(space.startedAt) && elapsedSeconds >= discussUnlockSec);
  const secondsToHints = timerEnded
    ? 0
    : space.startedAt
      ? Math.min(remainingSeconds, Math.max(0, hintsUnlockSec - elapsedSeconds))
      : Math.min(durationMinutes * 60, hintsUnlockSec);
  const secondsToDiscuss = timerEnded
    ? 0
    : space.startedAt
      ? Math.min(remainingSeconds, Math.max(0, discussUnlockSec - elapsedSeconds))
      : Math.min(durationMinutes * 60, discussUnlockSec);

  const selfMember = space.members.find((m) => m.userId === viewerUserId);
  const reactions = Array.isArray(space.reactions) ? space.reactions.slice(-SPACE_MAX_REACTIONS) : [];

  return {
    id: space.id,
    code: space.code,
    name: space.name,
    ownerUserId: space.ownerUserId,
    isOwner: space.ownerUserId === viewerUserId,
    maxMembers: MAX_SPACE_MEMBERS,
    memberCount: space.members.length,
    members: space.members.map((m) => ({
      userId: m.userId,
      handle: m.handle,
      displayName: m.displayName,
      joinedAt: m.joinedAt,
      passedCount: m.passedCount,
      totalCases: m.totalCases,
      lastRunAt: m.lastRunAt,
      isSelf: m.userId === viewerUserId,
      isOwner: m.userId === space.ownerUserId,
      ...(codesRevealed ? { code: m.code } : {}),
    })),
    problem: space.problem
      ? {
          ...space.problem,
          tags: hintsUnlocked ? space.problem.tags : [],
          tagsVisible: hintsUnlocked,
        }
      : null,
    durationMinutes,
    startedAt: space.startedAt,
    endsAt: endsMs ? new Date(endsMs).toISOString() : null,
    serverNowMs: nowMs,
    elapsedSeconds,
    elapsedMinutes,
    remainingSeconds,
    timerRunning,
    timerEnded,
    codesRevealed,
    hintsUnlocked,
    discussUnlocked,
    secondsToHints,
    secondsToDiscuss,
    testCases: space.testCases,
    editorialStatus: space.editorialStatus,
    editorialError: space.editorialError,
    editorialReady: space.editorialStatus === "ready" && Boolean(space.editorial),
    editorialHasStatement: Boolean(space.editorial?.hasStatement),
    editorialSource: space.editorialSource ?? null,
    myCode: selfMember?.code ?? DEFAULT_CPP_TEMPLATE,
    hints: space.hints.filter((h) => h.userId === viewerUserId),
    aiMessages: space.messages.filter((m) => m.channel === "ai" && m.userId === viewerUserId),
    peerMessages: space.messages.filter((m) => m.channel === "peer"),
    reactions,
    revision: space.revision ?? 0,
    updatedAt: space.updatedAt,
  };
}

export async function listSpacesForUser(userId: string): Promise<SpaceSummary[]> {
  const next = writeQueue.then(async () => {
    const store = await readSpacesStore();
    const prevCodes = isKvConfigured() ? new Set(store.spaces.map((s) => s.code)) : undefined;
    const prevSnapshots = isKvConfigured()
      ? new Map(store.spaces.map((s) => [s.code, JSON.stringify(s)]))
      : undefined;
    const nowMs = Date.now();
    if (pruneStore(store, nowMs)) {
      await writeSpacesStore(store, prevCodes, prevSnapshots);
    }
    return store.spaces
      .filter((s) => s.members.some((m) => m.userId === userId))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((s) => {
        const endsMs = getSpaceEndsMs(s);
        return {
          code: s.code,
          name: s.name,
          isOwner: s.ownerUserId === userId,
          memberCount: s.members.length,
          maxMembers: MAX_SPACE_MEMBERS,
          problemKey: s.problem?.key ?? null,
          problemName: s.problem?.name ?? null,
          problemRating: s.problem?.rating ?? null,
          durationMinutes: s.durationMinutes ?? DEFAULT_SPACE_DURATION_MINUTES,
          startedAt: s.startedAt,
          endsAt: endsMs ? new Date(endsMs).toISOString() : null,
          timerEnded: Boolean(endsMs && nowMs >= endsMs),
          editorialStatus: s.editorialStatus,
          updatedAt: s.updatedAt,
        };
      });
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function getSpaceByCode(code: string): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  const next = writeQueue.then(async () => {
    const store = await readSpacesStore();
    const prevCodes = isKvConfigured() ? new Set(store.spaces.map((s) => s.code)) : undefined;
    const prevSnapshots = isKvConfigured()
      ? new Map(store.spaces.map((s) => [s.code, JSON.stringify(s)]))
      : undefined;
    if (pruneStore(store, Date.now())) {
      await writeSpacesStore(store, prevCodes, prevSnapshots);
    }
    return store.spaces.find((s) => s.code === normalized) ?? null;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function touchSpaceMember(code: string, userId: string): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  const next = writeQueue.then(async () => {
    const store = await readSpacesStore();
    const prevCodes = isKvConfigured() ? new Set(store.spaces.map((s) => s.code)) : undefined;
    const prevSnapshots = isKvConfigured()
      ? new Map(store.spaces.map((s) => [s.code, JSON.stringify(s)]))
      : undefined;
    const nowMs = Date.now();
    let dirty = pruneStore(store, nowMs);
    const space = store.spaces.find((s) => s.code === normalized) ?? null;
    if (space) {
      const member = space.members.find((m) => m.userId === userId);
      if (member) {
        const lastMs = Date.parse(member.lastSeenAt ?? member.joinedAt);
        if (!Number.isFinite(lastMs) || nowMs - lastMs >= SPACE_HEARTBEAT_FLUSH_MS) {
          member.lastSeenAt = new Date(nowMs).toISOString();
          dirty = true;
        }
      }
    }
    if (dirty) {
      await writeSpacesStore(store, prevCodes, prevSnapshots);
    }
    return space;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function closeSpace(code: string, userId: string): Promise<boolean> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const idx = store.spaces.findIndex((s) => s.code === normalized);
    if (idx === -1) return false;
    if (store.spaces[idx].ownerUserId !== userId) return false;
    store.spaces.splice(idx, 1);
    return true;
  });
}

export async function createSpace(input: {
  name: string;
  durationMinutes?: number;
  ownerUserId: string;
  ownerHandle: string;
  ownerDisplayName: string;
}): Promise<SpaceRecord> {
  const safeDuration = Math.min(
    MAX_SPACE_DURATION_MINUTES,
    Math.max(
      MIN_SPACE_DURATION_MINUTES,
      Math.round(input.durationMinutes ?? DEFAULT_SPACE_DURATION_MINUTES)
    )
  );
  return mutateSpaces((store) => {
    let code = generateSpaceCode();
    while (store.spaces.some((s) => s.code === code)) {
      code = generateSpaceCode();
    }
    const now = new Date().toISOString();
    const record: SpaceRecord = {
      id: crypto.randomUUID(),
      code,
      name: input.name.trim().slice(0, 60) || `Space ${code}`,
      ownerUserId: input.ownerUserId,
      members: [
        {
          userId: input.ownerUserId,
          handle: input.ownerHandle.trim().slice(0, 24) || "Host",
          displayName: input.ownerDisplayName.trim().slice(0, 32) || "Host",
          joinedAt: now,
          lastSeenAt: now,
          code: DEFAULT_CPP_TEMPLATE,
          codeUpdatedAt: now,
          passedCount: 0,
          totalCases: 0,
          lastRunAt: null,
        },
      ],
      problem: null,
      durationMinutes: safeDuration,
      startedAt: null,
      endsAt: null,
      testCases: [{ id: crypto.randomUUID(), input: "", expected: "" }],
      editorialStatus: "idle",
      editorialStartedAt: null,
      editorialError: null,
      editorial: null,
      officialEditorial: null,
      editorialSource: null,
      hints: [],
      messages: [],
      reactions: [],
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.spaces.unshift(record);
    return record;
  });
}

export async function joinSpace(input: {
  code: string;
  userId: string;
  handle: string;
  displayName: string;
}): Promise<{ ok: true; space: SpaceRecord } | { ok: false; status: number; error: string }> {
  const normalized = input.code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space) {
      return { ok: false, status: 404, error: "Space not found. Check the space ID." };
    }
    const now = new Date().toISOString();
    const existing = space.members.find((m) => m.userId === input.userId);
    if (existing) {
      if (input.handle.trim()) existing.handle = input.handle.trim().slice(0, 24);
      if (input.displayName.trim()) existing.displayName = input.displayName.trim().slice(0, 32);
      existing.lastSeenAt = now;
      bump(space, now);
      return { ok: true, space };
    }
    if (space.members.length >= MAX_SPACE_MEMBERS) {
      return {
        ok: false,
        status: 409,
        error: `This space is full (${MAX_SPACE_MEMBERS}/${MAX_SPACE_MEMBERS} members).`,
      };
    }
    space.members.push({
      userId: input.userId,
      handle: input.handle.trim().slice(0, 24) || `Coder ${space.members.length + 1}`,
      displayName: input.displayName.trim().slice(0, 32) || `Coder ${space.members.length + 1}`,
      joinedAt: now,
      lastSeenAt: now,
      code: DEFAULT_CPP_TEMPLATE,
      codeUpdatedAt: now,
      passedCount: 0,
      totalCases: 0,
      lastRunAt: null,
    });
    bump(space, now);
    return { ok: true, space };
  });
}

export async function leaveSpace(code: string, userId: string): Promise<boolean> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const idx = store.spaces.findIndex((s) => s.code === normalized);
    if (idx === -1) return false;
    const space = store.spaces[idx];
    const prevCount = space.members.length;
    space.members = space.members.filter((m) => m.userId !== userId);
    if (space.members.length === prevCount) {
      return false;
    }
    if (space.members.length === 0) {
      store.spaces.splice(idx, 1);
      return true;
    }
    if (space.ownerUserId === userId) {
      space.ownerUserId = space.members[0].userId;
    }
    bump(space);
    return true;
  });
}

export async function setSpaceProblem(
  code: string,
  ownerUserId: string,
  problem: CfProblem,
  dataset?: {
    statement: StructuredCfStatement;
    officialEditorial: string | null;
  } | null
): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || space.ownerUserId !== ownerUserId) return null;
    const now = new Date().toISOString();
    const datasetCases = dataset?.statement.examples?.map((ex, i) => ({
      id: `sample-${i + 1}-${Date.now()}`,
      input: ex.input,
      expected: ex.output,
    }));
    space.problem = {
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
    space.startedAt = null;
    space.endsAt = null;
    space.editorialStatus = "preparing";
    space.editorialStartedAt = now;
    space.editorialError = null;
    space.editorial = null;
    space.officialEditorial = dataset?.officialEditorial ?? null;
    space.editorialSource = dataset?.officialEditorial ? "dataset" : null;
    space.hints = [];
    space.messages = [];
    space.reactions = [];
    space.testCases =
      datasetCases && datasetCases.length > 0
        ? datasetCases
        : [{ id: crypto.randomUUID(), input: "", expected: "" }];
    for (const member of space.members) {
      member.code = DEFAULT_CPP_TEMPLATE;
      member.codeUpdatedAt = now;
      member.passedCount = 0;
      member.totalCases = 0;
      member.lastRunAt = null;
    }
    bump(space, now);
    return space;
  });
}

export async function setSpaceDuration(
  code: string,
  ownerUserId: string,
  durationMinutes: number
): Promise<{ ok: true; space: SpaceRecord } | { ok: false; status: number; error: string }> {
  const normalized = code.trim().toUpperCase();
  const safe = Math.min(
    MAX_SPACE_DURATION_MINUTES,
    Math.max(MIN_SPACE_DURATION_MINUTES, Math.round(durationMinutes))
  );
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space) return { ok: false, status: 404, error: "Space not found." };
    if (space.ownerUserId !== ownerUserId) {
      return { ok: false, status: 403, error: "Only the space creator can change duration." };
    }
    if (space.startedAt) {
      return {
        ok: false,
        status: 409,
        error: "Reset the round before changing the timer duration.",
      };
    }
    space.durationMinutes = safe;
    bump(space);
    return { ok: true, space };
  });
}

export async function startSpaceTimer(
  code: string,
  ownerUserId: string,
  durationMinutes?: number
): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.problem || space.ownerUserId !== ownerUserId) return null;
    const nowMs = Date.now();
    if (!space.startedAt) {
      const safeDuration =
        typeof durationMinutes === "number" && Number.isFinite(durationMinutes)
          ? Math.min(
              MAX_SPACE_DURATION_MINUTES,
              Math.max(MIN_SPACE_DURATION_MINUTES, Math.round(durationMinutes))
            )
          : space.durationMinutes || DEFAULT_SPACE_DURATION_MINUTES;
      space.durationMinutes = safeDuration;
      space.startedAt = new Date(nowMs).toISOString();
      space.endsAt = new Date(nowMs + safeDuration * 60 * 1000).toISOString();
      space.reactions = [];
    }
    bump(space, new Date(nowMs).toISOString());
    return space;
  });
}

export async function resetSpaceTimer(
  code: string,
  ownerUserId: string
): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || space.ownerUserId !== ownerUserId) return null;
    space.startedAt = null;
    space.endsAt = null;
    space.hints = [];
    space.messages = [];
    space.reactions = [];
    for (const m of space.members) {
      m.passedCount = 0;
      m.totalCases = 0;
      m.lastRunAt = null;
    }
    bump(space);
    return space;
  });
}

export async function updateSpaceStatement(
  code: string,
  memberUserId: string,
  pastedStatement: string,
  extractedCases?: SpaceTestCase[],
  expectedProblemKey?: string
): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.problem) return null;
    if (!space.members.some((m) => m.userId === memberUserId)) return null;
    if (expectedProblemKey && space.problem.key !== expectedProblemKey) return null;
    space.problem.pastedStatement = pastedStatement.slice(0, 14000);
    if (extractedCases && extractedCases.length > 0) {
      space.testCases = extractedCases.slice(0, 10).map((tc) => ({
        id: tc.id || crypto.randomUUID(),
        input: tc.input.slice(0, 20000),
        expected: tc.expected.slice(0, 20000),
      }));
    }
    bump(space);
    return space;
  });
}

export async function saveSpaceTestCases(
  code: string,
  memberUserId: string,
  testCases: SpaceTestCase[],
  expectedProblemKey?: string
): Promise<SpaceRecord | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space) return null;
    if (!space.members.some((m) => m.userId === memberUserId)) return null;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return null;
    space.testCases = testCases.slice(0, 10).map((tc) => ({
      id: tc.id || crypto.randomUUID(),
      input: tc.input.slice(0, 20000),
      expected: tc.expected.slice(0, 20000),
    }));
    bump(space);
    return space;
  });
}

export async function saveMemberCode(
  code: string,
  userId: string,
  cppCode: string,
  expectedProblemKey?: string
): Promise<boolean> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space) return false;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return false;
    const member = space.members.find((m) => m.userId === userId);
    if (!member) return false;
    const now = new Date().toISOString();
    member.code = cppCode.slice(0, 60000);
    member.codeUpdatedAt = now;
    member.lastSeenAt = now;
    bump(space, now);
    return true;
  });
}

export async function saveMemberRunSummary(
  code: string,
  userId: string,
  passedCount: number,
  totalCases: number,
  cppCode?: string,
  expectedProblemKey?: string
): Promise<void> {
  const normalized = code.trim().toUpperCase();
  await mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space) return;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return;
    const member = space.members.find((m) => m.userId === userId);
    if (!member) return;
    const now = new Date().toISOString();
    if (cppCode !== undefined) {
      member.code = cppCode.slice(0, 60000);
      member.codeUpdatedAt = now;
    }
    member.passedCount = passedCount;
    member.totalCases = totalCases;
    member.lastRunAt = now;
    member.lastSeenAt = now;
    bump(space, now);
  });
}

export async function setSpaceEditorialResult(
  code: string,
  problemKey: string,
  update: {
    status: EditorialStatus;
    editorial?: EditorialBrief | null;
    officialEditorial?: string | null;
    editorialSource?: SpaceEditorialSource | null;
    error?: string | null;
  }
): Promise<void> {
  const normalized = code.trim().toUpperCase();
  await mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || space.problem?.key !== problemKey) return;
    const now = new Date().toISOString();
    space.editorialStatus = update.status;
    if (update.status === "preparing") {
      space.editorialStartedAt = now;
    }
    if (update.editorial !== undefined) {
      space.editorial = update.editorial;
    }
    if (update.officialEditorial !== undefined) {
      space.officialEditorial = update.officialEditorial;
    }
    if (update.editorialSource !== undefined) {
      space.editorialSource = update.editorialSource;
    }
    space.editorialError = update.error ?? null;
    bump(space, now);
  });
}

export async function saveSpaceHint(
  code: string,
  hint: Omit<SpaceHint, "id" | "createdAt">,
  expectedProblemKey?: string,
  expectedStartedAt?: string | null
): Promise<SpaceHint | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.members.some((m) => m.userId === hint.userId)) return null;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return null;
    if (expectedStartedAt !== undefined && space.startedAt !== expectedStartedAt) return null;
    const existing = space.hints.find(
      (h) => h.userId === hint.userId && h.level === hint.level
    );
    if (existing) {
      existing.content = hint.content;
      existing.lang = hint.lang;
      bump(space);
      return existing;
    }
    const created: SpaceHint = {
      id: crypto.randomUUID(),
      userId: hint.userId,
      level: hint.level,
      lang: hint.lang,
      content: hint.content,
      createdAt: new Date().toISOString(),
    };
    space.hints.push(created);
    bump(space, created.createdAt);
    return created;
  });
}

export async function addSpaceMessage(
  code: string,
  msg: Omit<SpaceMessage, "id" | "createdAt">,
  expectedProblemKey?: string,
  expectedStartedAt?: string | null
): Promise<SpaceMessage | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.members.some((m) => m.userId === msg.userId)) return null;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return null;
    if (expectedStartedAt !== undefined && space.startedAt !== expectedStartedAt) return null;
    const created: SpaceMessage = {
      id: crypto.randomUUID(),
      channel: msg.channel,
      userId: msg.userId,
      authorHandle: msg.authorHandle,
      role: msg.role,
      lang: msg.lang,
      source: msg.source,
      content: msg.content.slice(0, 4000),
      createdAt: new Date().toISOString(),
    };
    space.messages.push(created);
    space.messages = capMessages(space.messages);
    bump(space, created.createdAt);
    return created;
  });
}

export async function addSpaceAiExchange(
  code: string,
  userMsg: Omit<SpaceMessage, "id" | "createdAt">,
  assistantMsg: Omit<SpaceMessage, "id" | "createdAt">,
  expectedProblemKey?: string,
  expectedStartedAt?: string | null
): Promise<{ userMessage: SpaceMessage; assistantMessage: SpaceMessage } | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.members.some((m) => m.userId === userMsg.userId)) return null;
    if (expectedProblemKey && space.problem?.key !== expectedProblemKey) return null;
    if (expectedStartedAt !== undefined && space.startedAt !== expectedStartedAt) return null;
    const now = new Date().toISOString();
    const userMessage: SpaceMessage = {
      id: crypto.randomUUID(),
      ...userMsg,
      content: userMsg.content.slice(0, 4000),
      createdAt: now,
    };
    const assistantMessage: SpaceMessage = {
      id: crypto.randomUUID(),
      ...assistantMsg,
      content: assistantMsg.content.slice(0, 12000),
      createdAt: now,
    };
    space.messages.push(userMessage, assistantMessage);
    space.messages = capMessages(space.messages);
    bump(space, now);
    return { userMessage, assistantMessage };
  });
}

export async function addSpaceReaction(
  code: string,
  reaction: Omit<SpaceReaction, "id" | "createdAt">
): Promise<SpaceReaction | null> {
  const normalized = code.trim().toUpperCase();
  return mutateSpaces((store) => {
    const space = store.spaces.find((s) => s.code === normalized);
    if (!space || !space.members.some((m) => m.userId === reaction.userId)) return null;
    const endsMs = getSpaceEndsMs(space);
    if (!space.startedAt || !endsMs || Date.now() >= endsMs) return null;
    if (!Array.isArray(space.reactions)) {
      space.reactions = [];
    }
    const created: SpaceReaction = {
      id: crypto.randomUUID(),
      userId: reaction.userId,
      handle: reaction.handle,
      emoji: reaction.emoji,
      createdAt: new Date().toISOString(),
    };
    space.reactions.push(created);
    if (space.reactions.length > SPACE_MAX_REACTIONS) {
      space.reactions = space.reactions.slice(-SPACE_MAX_REACTIONS);
    }
    bump(space, created.createdAt);
    return created;
  });
}
