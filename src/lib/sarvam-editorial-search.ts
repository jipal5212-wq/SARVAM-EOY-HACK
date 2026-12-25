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

const memCache = new Map<string, string>();
let diskCacheLoaded = false;
let cachedAgentId: string | null = null;
let agentInitPromise: Promise<string> | null = null;

async function ensureDiskCache(): Promise<void> {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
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
}

async function persistCache(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const obj: Record<string, string> = {};
    for (const [k, v] of memCache.entries()) {
      obj[k] = v;
    }
    const tmp = `${CACHE_FILE}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
    await fs.rename(tmp, CACHE_FILE);
  } catch {
    return;
  }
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

async function writeSavedAgentId(agentId: string): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(AGENT_FILE, JSON.stringify({ agentId }), "utf8");
  } catch {
    return;
  }
}

function getClient(): SarvamManagedAgents {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured");
  }
  return new SarvamManagedAgents({
    apiKey,
    timeout: 110_000,
    maxRetries: 1,
  });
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
      cachedAgentId = existing.id;
      await writeSavedAgentId(existing.id);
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
    const handle = client.agents.get(created.id);
    const agent = await handle;
    await agent.versions.save();
    await agent.deploy();
    cachedAgentId = created.id;
    await writeSavedAgentId(created.id);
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
      return null;
    }

    memCache.set(key, cleaned);
    void persistCache();
    return cleaned;
  } catch {
    return null;
  }
}
