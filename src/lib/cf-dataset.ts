import fs from "fs/promises";
import path from "path";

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

import { getDataDir } from "./data-dir";

const HF_BASE = "https://datasets-server.huggingface.co/filter";
const CACHE_DIR = getDataDir();
const CACHE_FILE = path.join(CACHE_DIR, "statement-cache.json");

const memCache = new Map<string, CfDatasetLookupResult | null>();
let diskCacheLoaded = false;

async function ensureDiskCache(): Promise<void> {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  try {
    const raw = await fs.readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Record<string, CfDatasetLookupResult>;
    for (const [k, v] of Object.entries(parsed)) {
      if (v?.statement) memCache.set(k, v);
    }
  } catch {
    return;
  }
}

async function persistDiskCache(): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const obj: Record<string, CfDatasetLookupResult> = {};
    for (const [k, v] of memCache.entries()) {
      if (v) obj[k] = v;
    }
    await fs.writeFile(CACHE_FILE, JSON.stringify(obj), "utf8");
  } catch {
    return;
  }
}

function formatLimit(val: number | string | null | undefined, unitSingular: string, unitPlural: string): string {
  if (val === null || val === undefined || val === "") {
    return "see Codeforces";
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
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (res.status === 429 || res.status >= 500) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as { rows?: Array<{ row?: HfRow }> };
      return data.rows?.[0]?.row ?? null;
    } catch {
      if (attempt === 0) {
        continue;
      }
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

  if (memCache.has(cacheKey)) {
    return memCache.get(cacheKey) ?? null;
  }

  let row = await querySplit("train", datasetId);
  if (!row) {
    row = await querySplit("test", datasetId);
  }

  if (!row || (!row.description && !row.input_format)) {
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

  memCache.set(cacheKey, result);
  void persistDiskCache();
  return result;
}
