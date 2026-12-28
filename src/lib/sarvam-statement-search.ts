import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { SarvamManagedAgents } from "@sarvam/managed-agents";
import {
  getCachedCfStatement,
  saveCachedCfStatement,
  type CfDatasetLookupResult,
} from "./cf-dataset";
import { getDataDir } from "./data-dir";
import { getSarvamApiKey } from "./env";
import { isKvConfigured, kvGetJson, kvSetJson } from "./kv-store";

const AGENT_NAME = "fcp-statement-researcher";
const DATA_DIR = getDataDir();
const AGENT_FILE = path.join(DATA_DIR, "statement-agent.json");
const KV_AGENT_ID_KEY = "fcp:stmt-agent-id";
const KV_AGENT_ID_TTL_SECONDS = 30 * 24 * 60 * 60;
const MISS_CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 40_000;

const missCache = new Map<string, number>();
const inflightMap = new Map<string, Promise<CfDatasetLookupResult | null>>();
let writeChain: Promise<unknown> = Promise.resolve();
let clientInstance: SarvamManagedAgents | null = null;
let cachedAgentKey: string | null = null;
let cachedAgentId: string | null = null;
let agentInitPromise: Promise<string> | null = null;

function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const next = writeChain.then(async () => {
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data), "utf8");
      await fs.rename(tmp, filePath);
    } catch {
      return;
    }
  });
  writeChain = next.catch(() => undefined);
  return next;
}

async function readSavedAgentId(): Promise<string | null> {
  try {
    const raw = await fs.readFile(AGENT_FILE, "utf8");
    const parsed = JSON.parse(raw) as { agentId?: string };
    return typeof parsed.agentId === "string" && parsed.agentId.trim()
      ? parsed.agentId.trim()
      : null;
  } catch {
    return null;
  }
}

async function persistAgentId(agentId: string): Promise<void> {
  void atomicWriteJson(AGENT_FILE, { agentId });
  if (isKvConfigured()) {
    await kvSetJson(KV_AGENT_ID_KEY, agentId, KV_AGENT_ID_TTL_SECONDS).catch(() => undefined);
  }
}

function getClient(): SarvamManagedAgents {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured");
  }
  if (clientInstance && cachedAgentKey === apiKey) {
    return clientInstance;
  }
  cachedAgentKey = apiKey;
  cachedAgentId = null;
  agentInitPromise = null;
  clientInstance = new SarvamManagedAgents({
    apiKey,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });
  return clientInstance;
}

async function ensureStatementAgentId(client: SarvamManagedAgents): Promise<string> {
  if (cachedAgentId) return cachedAgentId;
  if (agentInitPromise) return agentInitPromise;

  agentInitPromise = (async () => {
    if (isKvConfigured()) {
      const fromKv = await kvGetJson<string | { agentId?: string }>(KV_AGENT_ID_KEY).catch(
        () => null
      );
      const kvId =
        typeof fromKv === "string"
          ? fromKv.trim()
          : typeof fromKv?.agentId === "string"
            ? fromKv.agentId.trim()
            : "";
      if (kvId) {
        try {
          await client.agents.get(kvId);
          cachedAgentId = kvId;
          void atomicWriteJson(AGENT_FILE, { agentId: kvId });
          return kvId;
        } catch {
        }
      }
    }

    const fromDisk = await readSavedAgentId();
    if (fromDisk) {
      try {
        await client.agents.get(fromDisk);
        cachedAgentId = fromDisk;
        if (isKvConfigured()) {
          await kvSetJson(KV_AGENT_ID_KEY, fromDisk, KV_AGENT_ID_TTL_SECONDS).catch(
            () => undefined
          );
        }
        return fromDisk;
      } catch {
      }
    }

    const list = await client.agents.list();
    const existing = list.data?.find((item) => item.name === AGENT_NAME);
    if (existing?.id) {
      const existingAgent = await client.agents.get(existing.id);
      if (existing.deployState !== "deployed" && !existing.liveVersion) {
        try {
          await existingAgent.versions.save();
          await existingAgent.deploy();
        } catch {
        }
      }
      cachedAgentId = existing.id;
      await persistAgentId(existing.id);
      return existing.id;
    }

    const created = await client.agents.create({
      name: AGENT_NAME,
      description: "Finds exact Codeforces problem statements using web search for F*cp.",
      instructions: [
        "You are a precise Codeforces problem statement researcher.",
        "Always use web_search to retrieve the EXACT full official Codeforces problem statement for the requested problem.",
        "Never guess, summarize away constraints, or fabricate missing sections or sample tests.",
        "Return ONLY valid JSON matching either:",
        '{"found":true,"title":"...","timeLimit":"...","memoryLimit":"...","description":"...","inputFormat":"...","outputFormat":"...","examples":[{"input":"...","output":"..."}],"note":"...","sourceUrl":"..."}',
        'or {"found":false} if you cannot verify the exact problem statement from web search.',
      ].join("\n"),
      settings: {
        version: 1,
        builtin_tools: {
          web_search: true,
          sandbox: false,
          code_mode: false,
          todo: false,
          schedules: false,
          clarify: false,
          subagents: false,
        },
      },
    });
    const agent = await client.agents.get(created.id);
    await agent.versions.save();
    await agent.deploy();
    cachedAgentId = created.id;
    await persistAgentId(created.id);
    return created.id;
  })();

  try {
    return await agentInitPromise;
  } finally {
    agentInitPromise = null;
  }
}

function cleanCitations(text: string): string {
  return text.replace(/\s*\[cite:[^\]]+\]/g, "").trim();
}

function cleanField(value: unknown, maxLen: number): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value).slice(0, maxLen);
  }
  if (typeof value !== "string") return "";
  return cleanCitations(value.replace(/\r\n/g, "\n")).slice(0, maxLen);
}

function extractOuterJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = cleanCitations(raw);
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeExamples(raw: unknown): Array<{ input: string; output: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const item = entry as { input?: unknown; output?: unknown };
      const input =
        typeof item.input === "string"
          ? cleanCitations(item.input.replace(/\r\n/g, "\n")).slice(0, 20000)
          : "";
      const output =
        typeof item.output === "string"
          ? cleanCitations(item.output.replace(/\r\n/g, "\n")).slice(0, 20000)
          : "";
      if (!input && !output) return null;
      return { input, output };
    })
    .filter((entry): entry is { input: string; output: string } => entry !== null)
    .slice(0, 10);
}

export async function fetchCfStatementWithSarvamWeb(input: {
  contestId: number;
  index: string;
  key: string;
  name: string;
  url: string;
}): Promise<CfDatasetLookupResult | null> {
  const upperIndex = input.index.trim().toUpperCase();
  const cacheKey = `${input.contestId}${upperIndex}`;
  const datasetId = `${input.contestId}/${upperIndex}`;

  const cached = await getCachedCfStatement(input.contestId, upperIndex);
  if (cached) {
    return cached;
  }

  const missedAt = missCache.get(cacheKey);
  if (missedAt && Date.now() - missedAt < MISS_CACHE_TTL_MS) {
    return null;
  }

  const existingInflight = inflightMap.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const job = (async (): Promise<CfDatasetLookupResult | null> => {
    try {
      const client = getClient();
      const agentId = await ensureStatementAgentId(client);
      const agent = await client.agents.get(agentId);
      const session = await agent.sessions.create({
        title: `Statement ${input.key}`,
      });

      const promptPrefix = "Use web_search to find the EXACT full Codeforces problem statement";
      const prompt = [
        `${promptPrefix} for ${input.key} "${input.name}" (${input.url}).`,
        "Return strict JSON only with keys: found, title, timeLimit, memoryLimit, description, inputFormat, outputFormat, examples (array of {input, output}), note, sourceUrl.",
        "Preserve all constraints and sample test cases verbatim. Do NOT guess or fabricate anything.",
        'If you cannot verify the exact full problem statement via web_search, return {"found":false}.',
      ].join(" ");

      const turnRef = await session.turns.create({ input: prompt });
      if (turnRef.status !== "completed") {
        return null;
      }

      const turn = await session.turns.get(turnRef.id);
      const textChunks: string[] = [];
      for (const msg of turn.output ?? []) {
        const msgRole = (msg as { role?: string }).role;
        if (msgRole === "user") continue;
        for (const part of msg.parts ?? []) {
          if (part.type === "text" && typeof part.text === "string") {
            const t = part.text.trim();
            if (t && !t.startsWith(promptPrefix)) {
              textChunks.push(t);
            }
          }
        }
      }

      const parsed = extractOuterJsonObject(textChunks.join("\n\n"));
      if (!parsed) {
        return null;
      }

      if (parsed.found === false) {
        missCache.set(cacheKey, Date.now());
        return null;
      }

      if (parsed.found !== true) {
        return null;
      }

      const description = cleanField(parsed.description, 14000);
      const inputFormat = cleanField(parsed.inputFormat, 8000);
      if (description.length < 20 && !inputFormat) {
        return null;
      }

      const title = cleanField(parsed.title, 240) || input.name.trim().slice(0, 240);
      const timeLimit = cleanField(parsed.timeLimit, 80) || "—";
      const memoryLimit = cleanField(parsed.memoryLimit, 80) || "—";
      const outputFormat = cleanField(parsed.outputFormat, 8000);
      const note = cleanField(parsed.note, 8000);
      const examples = normalizeExamples(parsed.examples);

      const result: CfDatasetLookupResult = {
        statement: {
          id: datasetId,
          contestId: input.contestId,
          index: upperIndex,
          title,
          timeLimit,
          memoryLimit,
          inputMode: "standard input",
          description,
          inputFormat,
          outputFormat,
          examples,
          note,
          source: "sarvam_web",
        },
        officialEditorial: null,
      };

      missCache.delete(cacheKey);
      await saveCachedCfStatement(input.contestId, upperIndex, result);
      return result;
    } catch (err) {
      console.error(
        "Sarvam statement search failed:",
        input.key,
        err instanceof Error ? err.message : "unknown error"
      );
      return null;
    }
  })();

  inflightMap.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inflightMap.delete(cacheKey);
  }
}
