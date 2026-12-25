import type { CfProblem, CfSubmission, CfUserInfo, RatingPoint, Verdict } from "./types";

const CF_API_BASE = "https://codeforces.com/api";
const CF_TIMEOUT_MS = 10000;
const PROBLEMSET_CACHE_TTL_MS = 60 * 60 * 1000;

interface CfResponse<T> {
  status: "OK" | "FAILED";
  comment?: string;
  result?: T;
}

interface RawCfProblem {
  contestId?: number;
  index: string;
  name: string;
  type?: string;
  rating?: number;
  tags?: string[];
}

interface RawCfRatingChange {
  contestName?: string;
  newRating: number;
  ratingUpdateTimeSeconds: number;
}

let cachedProblems: { items: CfProblem[]; fetchedAt: number } | null = null;

async function cfFetch<T>(path: string, timeoutMs: number = CF_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${CF_API_BASE}${path}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = (await res.json()) as CfResponse<T>;
    if (!res.ok || data.status !== "OK" || data.result === undefined) {
      throw new Error(data.comment || `Codeforces API error (${res.status})`);
    }
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

export function buildProblemUrl(contestId: number, index: string): string {
  return `https://codeforces.com/problemset/problem/${contestId}/${index}`;
}

export function buildProblemKey(contestId: number, index: string): string {
  return `${contestId}${index}`;
}

export function computeTargetRating(rating: number): number {
  if (!Number.isFinite(rating) || rating <= 0) {
    return 800;
  }
  const rounded = Math.round(rating / 100) * 100;
  return Math.max(800, rounded + 200);
}

export async function getUserInfo(handle: string): Promise<CfUserInfo> {
  const clean = handle.trim();
  if (!clean) {
    throw new Error("Codeforces handle is required");
  }
  const users = await cfFetch<Array<{
    handle: string;
    rating?: number;
    maxRating?: number;
    rank?: string;
    titlePhoto?: string;
  }>>(`/user.info?handles=${encodeURIComponent(clean)}`);
  const user = users[0];
  if (!user) {
    throw new Error("Codeforces handle not found");
  }
  return {
    handle: user.handle,
    rating: user.rating ?? 0,
    maxRating: user.maxRating ?? user.rating ?? 0,
    rank: user.rank ?? "unrated",
    titlePhoto: user.titlePhoto,
  };
}

export async function getUserStatus(handle: string, count: number = 100): Promise<CfSubmission[]> {
  const clean = handle.trim();
  if (!clean) {
    return [];
  }
  const safeCount = Math.max(1, Math.min(500, Math.floor(count)));
  return cfFetch<CfSubmission[]>(
    `/user.status?handle=${encodeURIComponent(clean)}&from=1&count=${safeCount}`
  );
}

export async function getUserRatingHistory(handle: string): Promise<RatingPoint[]> {
  const clean = handle.trim();
  if (!clean) {
    return [];
  }
  try {
    const changes = await cfFetch<RawCfRatingChange[]>(
      `/user.rating?handle=${encodeURIComponent(clean)}`
    );
    return changes.slice(-24).map((entry) => ({
      date: new Date(entry.ratingUpdateTimeSeconds * 1000).toISOString().slice(0, 10),
      rating: entry.newRating,
      contestName: entry.contestName,
    }));
  } catch {
    return [];
  }
}

export async function getProblemset(): Promise<CfProblem[]> {
  if (cachedProblems && Date.now() - cachedProblems.fetchedAt < PROBLEMSET_CACHE_TTL_MS) {
    return cachedProblems.items;
  }
  const data = await cfFetch<{ problems: RawCfProblem[] }>("/problemset.problems", 15000);
  const items: CfProblem[] = [];
  for (const problem of data.problems ?? []) {
    if (!problem.contestId || !problem.index || problem.type === "QUESTION") {
      continue;
    }
    const key = buildProblemKey(problem.contestId, problem.index);
    items.push({
      contestId: problem.contestId,
      index: problem.index,
      name: problem.name,
      rating: problem.rating,
      tags: Array.isArray(problem.tags) ? problem.tags : [],
      key,
      url: buildProblemUrl(problem.contestId, problem.index),
    });
  }
  cachedProblems = { items, fetchedAt: Date.now() };
  return items;
}

export async function lookupProblemById(
  contestId: number,
  index: string
): Promise<CfProblem | null> {
  const normalized = index.trim().toUpperCase();
  const problemset = await getProblemset();
  const exact = problemset.find(
    (p) => p.contestId === contestId && p.index.toUpperCase() === normalized
  );
  return exact ?? null;
}

export function pickVerificationProblem(): {
  contestId: number;
  index: string;
  name: string;
  url: string;
} {
  const pool = [
    { contestId: 4, index: "A", name: "Watermelon" },
    { contestId: 71, index: "A", name: "Way Too Long Words" },
    { contestId: 231, index: "A", name: "Team" },
    { contestId: 282, index: "A", name: "Bit++" },
    { contestId: 158, index: "A", name: "Next Round" },
    { contestId: 50, index: "A", name: "Domino piling" },
  ];
  const choice = pool[Math.floor(Math.random() * pool.length)];
  return {
    ...choice,
    url: buildProblemUrl(choice.contestId, choice.index),
  };
}

export async function pickDailyProblem(
  rating: number,
  excludedKeys: Iterable<string>
): Promise<CfProblem> {
  const targetRating = computeTargetRating(rating);
  const excluded = new Set(excludedKeys);
  const problemset = await getProblemset();

  let candidates = problemset.filter(
    (p) => p.rating === targetRating && !excluded.has(p.key)
  );
  if (candidates.length === 0) {
    candidates = problemset.filter(
      (p) =>
        typeof p.rating === "number" &&
        Math.abs(p.rating - targetRating) <= 100 &&
        !excluded.has(p.key)
    );
  }
  if (candidates.length === 0) {
    candidates = problemset.filter((p) => typeof p.rating === "number" && !excluded.has(p.key));
  }
  if (candidates.length === 0) {
    throw new Error("No eligible Codeforces problems found");
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}

export async function getSolvedProblemKeys(handle: string): Promise<Set<string>> {
  const solved = new Set<string>();
  try {
    const submissions = await getUserStatus(handle, 300);
    for (const sub of submissions) {
      if (sub.verdict === "OK" && sub.problem.contestId) {
        solved.add(buildProblemKey(sub.problem.contestId, sub.problem.index));
      }
    }
  } catch {
    return solved;
  }
  return solved;
}

export async function checkCompileErrorVerification(
  handle: string,
  contestId: number,
  index: string,
  sinceEpochSec: number
): Promise<{ verified: boolean; submissionId?: number; creationTimeSeconds?: number }> {
  const submissions = await getUserStatus(handle, 50);
  const match = submissions.find(
    (sub) =>
      sub.problem.contestId === contestId &&
      sub.problem.index.toUpperCase() === index.toUpperCase() &&
      sub.verdict === "COMPILATION_ERROR" &&
      sub.creationTimeSeconds >= sinceEpochSec - 15
  );
  if (!match) {
    return { verified: false };
  }
  return {
    verified: true,
    submissionId: match.id,
    creationTimeSeconds: match.creationTimeSeconds,
  };
}

function mapCfVerdict(raw?: string): Verdict {
  switch (raw) {
    case "OK":
      return "AC";
    case "WRONG_ANSWER":
      return "WA";
    case "TIME_LIMIT_EXCEEDED":
      return "TLE";
    case "MEMORY_LIMIT_EXCEEDED":
      return "MLE";
    case "RUNTIME_ERROR":
      return "RE";
    case "COMPILATION_ERROR":
      return "CE";
    default:
      return "NONE";
  }
}

export async function checkAcceptedSubmission(
  handle: string,
  contestId: number,
  index: string,
  sinceEpochSec: number
): Promise<{
  verdict: Verdict;
  submissionId?: number;
  creationTimeSeconds?: number;
}> {
  const submissions = await getUserStatus(handle, 50);
  const matching = submissions.filter(
    (sub) =>
      sub.problem.contestId === contestId &&
      sub.problem.index.toUpperCase() === index.toUpperCase() &&
      sub.creationTimeSeconds >= sinceEpochSec - 15
  );
  if (matching.length === 0) {
    return { verdict: "NONE" };
  }
  const accepted = matching.find((sub) => sub.verdict === "OK");
  if (accepted) {
    return {
      verdict: "AC",
      submissionId: accepted.id,
      creationTimeSeconds: accepted.creationTimeSeconds,
    };
  }
  const latestFinal = matching.find((sub) => sub.verdict && sub.verdict !== "TESTING");
  if (!latestFinal) {
    return { verdict: "NONE" };
  }
  return {
    verdict: mapCfVerdict(latestFinal.verdict),
    submissionId: latestFinal.id,
    creationTimeSeconds: latestFinal.creationTimeSeconds,
  };
}
