import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getDataDir } from "./data-dir";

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
  source: "hf_dataset";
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

const HF_BASE = "https://datasets-server.huggingface.co/filter";
const CACHE_DIR = getDataDir();
const CACHE_FILE = path.join(CACHE_DIR, "statement-cache.json");
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

const memCache = new Map<string, CfDatasetLookupResult>();
const missCache = new Map<string, number>();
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

async function querySplit(split: "train" | "test", datasetId: string): Promise<HfRow | null> {
  const where = `"id"='${datasetId}'`;
  const url = `${HF_BASE}?dataset=open-r1%2Fcodeforces&config=default&split=${split}&where=${encodeURIComponent(where)}&offset=0&length=1`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (res.status === 429 || res.status >= 500) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as { rows?: Array<{ row?: HfRow }> };
      return data.rows?.[0]?.row ?? null;
    } catch {
      if (attempt === 0) continue;
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function fetchCfStatementFromDataset(
  contestId: number,
  index: string
): Promise<CfDatasetLookupResult | null> {
  await ensureDiskCache();
  const upperIndex = index.trim().toUpperCase();
  const datasetId = `${contestId}/${upperIndex}`;
  const cacheKey = `${contestId}${upperIndex}`;

  const hit = memCache.get(cacheKey);
  if (hit) {
    return hit;
  }
  const missedAt = missCache.get(cacheKey);
  if (missedAt && Date.now() - missedAt < NEGATIVE_CACHE_TTL_MS) {
    return null;
  }

  const [trainRow, testRow] = await Promise.all([
    querySplit("train", datasetId),
    querySplit("test", datasetId),
  ]);
  const row = trainRow ?? testRow;

  if (!row || (!row.description && !row.input_format)) {
    missCache.set(cacheKey, Date.now());
    return null;
  }

  const examples = Array.isArray(row.examples)
    ? row.examples
        .map((ex) => ({
          input: String(ex.input ?? "").replace(/\r\n/g, "\n").trim(),
          output: String(ex.output ?? "").replace(/\r\n/g, "\n").trim(),
        }))
        .filter((ex) => ex.input || ex.output)
        .slice(0, 10)
    : [];

  const result: CfDatasetLookupResult = {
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

  missCache.delete(cacheKey);
  memCache.set(cacheKey, result);
  if (memCache.size > MAX_CACHE_ENTRIES) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
  persistDiskCache();
  return result;
}
