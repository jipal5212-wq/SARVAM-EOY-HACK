import type { CfProblem } from "./types";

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
