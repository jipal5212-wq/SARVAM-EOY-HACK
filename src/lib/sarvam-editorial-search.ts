import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { SarvamManagedAgents } from "@sarvam/managed-agents";
import { getDataDir } from "./data-dir";
import { getSarvamApiKey } from "./env";

const AGENT_NAME = "fcp-editorial-researcher";
const DATA_DIR = getDataDir();
const AGENT_FILE = path.join(DATA_DIR, "managed-agent.json");
const CACHE_FILE = path.join(DATA_DIR, "web-editorial-cache.json");
const NEGATIVE_CACHE_TTL_MS = 60 * 60 * 1000;

const memCache = new Map<string, string>();
const missCache = new Map<string, number>();
let diskCachePromise: Promise<void> | null = null;
let writeChain: Promise<unknown> = Promise.resolve();
let clientInstance: SarvamManagedAgents | null = null;
let cachedAgentKey: string | null = null;
let cachedAgentId: string | null = null;
let agentInitPromise: Promise<string> | null = null;

function ensureDiskCache(): Promise<void> {
  if (!diskCachePromise) {
    diskCachePromise = (async () => {
      try {
        const raw = await fs.readFile(CACHE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && v.trim()) {
            memCache.set(k, v);
          }
        }
      } catch {
        return;
      }
    })();
  }
  return diskCachePromise;
}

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

function persistCache(): void {
  const obj: Record<string, string> = {};
  for (const [k, v] of memCache.entries()) {
    obj[k] = v;
  }
  void atomicWriteJson(CACHE_FILE, obj);
}

async function readSavedAgentId(): Promise<string | null> {
  try {
    const raw = await fs.readFile(AGENT_FILE, "utf8");
    const parsed = JSON.parse(raw) as { agentId?: string };
    return typeof parsed.agentId === "string" && parsed.agentId.trim() ? parsed.agentId.trim() : null;
  } catch {
    return null;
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
  clientInstance = new SarvamManagedAgents({
    apiKey,
    timeout: 45_000,
    maxRetries: 0,
  });
  return clientInstance;
}

async function ensureResearcherAgentId(client: SarvamManagedAgents): Promise<string> {
  if (cachedAgentId) return cachedAgentId;
  if (agentInitPromise) return agentInitPromise;

  agentInitPromise = (async () => {
    const fromDisk = await readSavedAgentId();
    if (fromDisk) {
      try {
        await client.agents.get(fromDisk);
        cachedAgentId = fromDisk;
        return fromDisk;
      } catch {
      }
    }

    const list = await client.agents.list();
    const existing = list.data?.find((item) => item.name === AGENT_NAME);
    if (existing?.id) {
      const existingAgent = await client.agents.get(existing.id);
      try {
        await existingAgent.versions.save();
        await existingAgent.deploy();
      } catch {
      }
      cachedAgentId = existing.id;
      void atomicWriteJson(AGENT_FILE, { agentId: existing.id });
      return existing.id;
    }

    const created = await client.agents.create({
      name: AGENT_NAME,
      description: "Finds Codeforces editorials using web search for F*cp.",
      instructions: [
        "You are an editorial researcher for competitive programming problems.",
        "Always use web_search to find the official Codeforces editorial or a verified solution write-up for the requested Codeforces problem.",
        "Return a factual summary with: core observations, algorithm/proof idea, time and space complexity, edge cases, and the source URL(s).",
        "If you cannot find the exact problem editorial via web search, reply exactly with NOT_FOUND instead of guessing.",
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
    void atomicWriteJson(AGENT_FILE, { agentId: created.id });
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

export async function searchEditorialWithSarvam(input: {
  problemKey: string;
  problemName: string;
  problemRating: number;
  tags: string[];
}): Promise<string | null> {
  await ensureDiskCache();
  const key = input.problemKey.trim().toUpperCase();
  if (memCache.has(key)) {
    return memCache.get(key) ?? null;
  }
  const missedAt = missCache.get(key);
  if (missedAt && Date.now() - missedAt < NEGATIVE_CACHE_TTL_MS) {
    return null;
  }

  try {
    const client = getClient();
    const agentId = await ensureResearcherAgentId(client);
    const agent = await client.agents.get(agentId);
    const session = await agent.sessions.create({
      title: `Editorial ${key}`,
    });

    const prompt = [
      `Find the exact editorial / tutorial and solution approach for Codeforces problem ${key} - ${input.problemName}.`,
      input.tags.length > 0 ? `Known tags: ${input.tags.join(", ")}.` : "",
      "Include key observations, algorithm outline, time/space complexity, edge cases, and source URLs. If you cannot verify the exact problem editorial, respond with NOT_FOUND.",
    ]
      .filter(Boolean)
      .join(" ");

    const result = await session.turns.create({ input: prompt });
    if (result.status !== "completed") {
      missCache.set(key, Date.now());
      return null;
    }

    const turn = await session.turns.get(result.id);
    const textChunks: string[] = [];
    for (const msg of turn.output ?? []) {
      const msgRole = (msg as { role?: string }).role;
      if (msgRole === "user") continue;
      for (const part of msg.parts ?? []) {
        if (part.type === "text" && typeof part.text === "string") {
          const t = part.text.trim();
          if (t && !t.startsWith("Find the exact editorial / tutorial")) {
            textChunks.push(t);
          }
        }
      }
    }

    const raw = textChunks.join("\n\n");
    const cleaned = cleanCitations(raw);
    if (!cleaned || /^NOT_FOUND\b/i.test(cleaned) || cleaned.length < 60) {
      missCache.set(key, Date.now());
      return null;
    }

    missCache.delete(key);
    memCache.set(key, cleaned);
    persistCache();
    return cleaned;
  } catch (err) {
    console.error("Sarvam editorial search failed:", key, err instanceof Error ? err.message : err);
    missCache.set(key, Date.now());
    return null;
  }
}
