import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getDataDir } from "./data-dir";
import { isKvConfigured, kvGetJson, kvSetJson } from "./kv-store";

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

export interface CfDatasetLookupResult {
  statement: StructuredCfStatement;
  officialEditorial: string | null;
}

interface HfRow {
  id?: string;
  title?: string;
  time_limit?: number | string | null;
  memory_limit?: number | string | null;
  input_mode?: string | null;
  description?: string | null;
  input_format?: string | null;
  output_format?: string | null;
  examples?: Array<{ input?: string; output?: string }> | null;
  note?: string | null;
  editorial?: string | null;
}

interface HfQueryOutcome {
  row: HfRow | null;
  definitive: boolean;
}

const HF_FILTER_BASE = "https://datasets-server.huggingface.co/filter";
const HF_SEARCH_BASE = "https://datasets-server.huggingface.co/search";
const CACHE_DIR = getDataDir();
const CACHE_FILE = path.join(CACHE_DIR, "statement-cache.json");
const KV_STMT_PREFIX = "fcp:stmt:";
const KV_STMT_TTL_SECONDS = 30 * 24 * 60 * 60;
const NEGATIVE_CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const HF_QUERY_TIMEOUT_MS = 12000;

const memCache = new Map<string, CfDatasetLookupResult>();
const missCache = new Map<string, number>();
const inflightMap = new Map<string, Promise<CfDatasetLookupResult | null>>();
let diskCachePromise: Promise<void> | null = null;
let writeChain: Promise<unknown> = Promise.resolve();

function ensureDiskCache(): Promise<void> {
  if (!diskCachePromise) {
    diskCachePromise = (async () => {
      try {
        const raw = await fs.readFile(CACHE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Record<string, CfDatasetLookupResult>;
        for (const [k, v] of Object.entries(parsed)) {
          if (v?.statement) memCache.set(k, v);
        }
      } catch {
        return;
      }
    })();
  }
  return diskCachePromise;
}

function persistDiskCache(): void {
  const next = writeChain.then(async () => {
    try {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      const entries = Array.from(memCache.entries()).slice(-MAX_CACHE_ENTRIES);
      const obj: Record<string, CfDatasetLookupResult> = {};
      for (const [k, v] of entries) {
        obj[k] = v;
      }
      const tmp = `${CACHE_FILE}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(obj), "utf8");
      await fs.rename(tmp, CACHE_FILE);
    } catch {
      return;
    }
  });
  writeChain = next.catch(() => undefined);
}

function formatLimit(
  val: number | string | null | undefined,
  unitSingular: string,
  unitPlural: string
): string {
  if (val === null || val === undefined || val === "") {
    return "—";
  }
  const num = Number(val);
  if (Number.isFinite(num)) {
    return `${num} ${num === 1 ? unitSingular : unitPlural}`;
  }
  return String(val);
}

function isUsableRow(row: HfRow | null | undefined, datasetId: string): row is HfRow {
  if (!row) return false;
  if (String(row.id ?? "").trim().toUpperCase() !== datasetId.toUpperCase()) return false;
  return Boolean(row.description || row.input_format);
}

function normalizeRow(
  row: HfRow,
  contestId: number,
  upperIndex: string,
  datasetId: string
): CfDatasetLookupResult {
  const examples = Array.isArray(row.examples)
    ? row.examples
        .map((ex) => ({
          input: String(ex.input ?? "").replace(/\r\n/g, "\n").trim(),
          output: String(ex.output ?? "").replace(/\r\n/g, "\n").trim(),
        }))
        .filter((ex) => ex.input || ex.output)
        .slice(0, 10)
    : [];

  return {
    statement: {
      id: datasetId,
      contestId,
      index: upperIndex,
      title: String(row.title ?? "").trim(),
      timeLimit: formatLimit(row.time_limit, "second", "seconds"),
      memoryLimit: formatLimit(row.memory_limit, "megabyte", "megabytes"),
      inputMode: row.input_mode === "stdio" || !row.input_mode ? "standard input" : row.input_mode,
      description: String(row.description ?? "").trim(),
      inputFormat: String(row.input_format ?? "").trim(),
      outputFormat: String(row.output_format ?? "").trim(),
      examples,
      note: String(row.note ?? "").trim(),
      source: "hf_dataset",
    },
    officialEditorial:
      typeof row.editorial === "string" && row.editorial.trim().length > 20
        ? row.editorial.trim()
        : null,
  };
}

async function storeCached(cacheKey: string, result: CfDatasetLookupResult): Promise<void> {
  missCache.delete(cacheKey);
  memCache.set(cacheKey, result);
  if (memCache.size > MAX_CACHE_ENTRIES) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
  persistDiskCache();
  if (isKvConfigured()) {
    await kvSetJson(`${KV_STMT_PREFIX}${cacheKey}`, result, KV_STMT_TTL_SECONDS).catch(
      () => undefined
    );
  }
}

function combineSignal(outer: AbortSignal, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const inner = new AbortController();
  const timer = setTimeout(() => inner.abort(), timeoutMs);
  const onOuterAbort = () => inner.abort();
  if (outer.aborted) {
    inner.abort();
  } else {
    outer.addEventListener("abort", onOuterAbort, { once: true });
  }
  return {
    signal: inner.signal,
    cleanup: () => {
      clearTimeout(timer);
      outer.removeEventListener("abort", onOuterAbort);
    },
  };
}

async function queryFilter(
  split: "train" | "test",
  datasetId: string,
  outerSignal: AbortSignal
): Promise<HfQueryOutcome> {
  const where = `"id"='${datasetId}'`;
  const url = `${HF_FILTER_BASE}?dataset=open-r1%2Fcodeforces&config=default&split=${split}&where=${encodeURIComponent(where)}&offset=0&length=1`;
  const { signal, cleanup } = combineSignal(outerSignal, HF_QUERY_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal, cache: "no-store" });
    if (res.status === 429 || res.status >= 500) {
      return { row: null, definitive: false };
    }
    if (!res.ok) return { row: null, definitive: false };
    const data = (await res.json()) as { rows?: Array<{ row?: HfRow }> };
    const candidate = data.rows?.[0]?.row ?? null;
    if (isUsableRow(candidate, datasetId)) {
      return { row: candidate, definitive: true };
    }
    return { row: null, definitive: true };
  } catch {
    return { row: null, definitive: false };
  } finally {
    cleanup();
  }
}

async function querySearch(
  split: "train" | "test",
  query: string,
  datasetId: string,
  outerSignal: AbortSignal
): Promise<HfQueryOutcome> {
  const url = `${HF_SEARCH_BASE}?dataset=open-r1%2Fcodeforces&config=default&split=${split}&query=${encodeURIComponent(query)}&offset=0&length=8`;
  const { signal, cleanup } = combineSignal(outerSignal, HF_QUERY_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal, cache: "no-store" });
    if (!res.ok) return { row: null, definitive: false };
    const data = (await res.json()) as { rows?: Array<{ row?: HfRow }> };
    const hit = (data.rows ?? [])
      .map((entry) => entry?.row ?? null)
      .find((row) => isUsableRow(row, datasetId));
    return { row: hit ?? null, definitive: false };
  } catch {
    return { row: null, definitive: false };
  } finally {
    cleanup();
  }
}

async function raceQueries(
  contestId: number,
  upperIndex: string,
  datasetId: string,
  titlePromise?: Promise<string | null>
): Promise<{ result: CfDatasetLookupResult | null; allFilterDefinitive: boolean }> {
  const raceAbort = new AbortController();
  let extraPending = Boolean(titlePromise);
  let remaining = 2 + (extraPending ? 1 : 0);
  let resolved = false;
  let filterDefinitiveCount = 0;

  return new Promise((resolve) => {
    const finish = (row: HfRow | null, allFilterDefinitive: boolean) => {
      if (resolved) return;
      resolved = true;
      raceAbort.abort();
      resolve({
        result: row ? normalizeRow(row, contestId, upperIndex, datasetId) : null,
        allFilterDefinitive,
      });
    };

    const attach = (isFilter: boolean, promise: Promise<HfQueryOutcome>) => {
      promise.then(
        (outcome) => {
          if (resolved) return;
          if (outcome.row) {
            finish(outcome.row, true);
            return;
          }
          if (isFilter && outcome.definitive) {
            filterDefinitiveCount += 1;
          }
          remaining -= 1;
          if (remaining === 0) {
            finish(null, filterDefinitiveCount >= 2);
          }
        },
        () => {
          if (resolved) return;
          remaining -= 1;
          if (remaining === 0) {
            finish(null, filterDefinitiveCount >= 2);
          }
        }
      );
    };

    attach(true, queryFilter("test", datasetId, raceAbort.signal));
    attach(true, queryFilter("train", datasetId, raceAbort.signal));

    if (titlePromise) {
      titlePromise
        .then((title) => {
          if (resolved) return;
          extraPending = false;
          remaining -= 1;
          const clean = title?.trim();
          if (clean && clean.length >= 2) {
            remaining += 2;
            attach(false, querySearch("train", clean, datasetId, raceAbort.signal));
            attach(false, querySearch("test", clean, datasetId, raceAbort.signal));
          } else if (remaining === 0) {
            finish(null, filterDefinitiveCount >= 2);
          }
        })
        .catch(() => {
          if (resolved) return;
          extraPending = false;
          remaining -= 1;
          if (remaining === 0) {
            finish(null, filterDefinitiveCount >= 2);
          }
        });
    } else if (remaining === 0 && !extraPending) {
      finish(null, false);
    }
  });
}

export async function getCachedCfStatement(
  contestId: number,
  index: string
): Promise<CfDatasetLookupResult | null> {
  await ensureDiskCache();
  const cacheKey = `${contestId}${index.trim().toUpperCase()}`;

  const memHit = memCache.get(cacheKey);
  if (memHit) {
    return memHit;
  }

  if (isKvConfigured()) {
    const kvHit = await kvGetJson<CfDatasetLookupResult>(`${KV_STMT_PREFIX}${cacheKey}`).catch(
      () => null
    );
    if (kvHit?.statement) {
      memCache.set(cacheKey, kvHit);
      if (memCache.size > MAX_CACHE_ENTRIES) {
        const firstKey = memCache.keys().next().value;
        if (firstKey) memCache.delete(firstKey);
      }
      persistDiskCache();
      return kvHit;
    }
  }

  return null;
}

export async function saveCachedCfStatement(
  contestId: number,
  index: string,
  result: CfDatasetLookupResult
): Promise<void> {
  await ensureDiskCache();
  const cacheKey = `${contestId}${index.trim().toUpperCase()}`;
  await storeCached(cacheKey, result);
}

export async function fetchCfStatementFromDataset(
  contestId: number,
  index: string,
  titleHint?: string | Promise<string | null>
): Promise<CfDatasetLookupResult | null> {
  const upperIndex = index.trim().toUpperCase();
  const datasetId = `${contestId}/${upperIndex}`;
  const cacheKey = `${contestId}${upperIndex}`;

  const cached = await getCachedCfStatement(contestId, upperIndex);
  if (cached) {
    return cached;
  }

  const missedAt = missCache.get(cacheKey);
  if (missedAt && Date.now() - missedAt < NEGATIVE_CACHE_TTL_MS) {
    return null;
  }

  const existingInflight = inflightMap.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const titlePromise =
    typeof titleHint === "string"
      ? Promise.resolve(titleHint)
      : titleHint;

  const job = (async () => {
    const { result, allFilterDefinitive } = await raceQueries(
      contestId,
      upperIndex,
      datasetId,
      titlePromise
    );
    if (result) {
      await storeCached(cacheKey, result);
      return result;
    }
    if (allFilterDefinitive) {
      missCache.set(cacheKey, Date.now());
    }
    return null;
  })();

  inflightMap.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inflightMap.delete(cacheKey);
  }
}
