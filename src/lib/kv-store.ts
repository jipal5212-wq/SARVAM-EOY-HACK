function getKvConfig(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

export function isKvConfigured(): boolean {
  return getKvConfig() !== null;
}

async function kvCommand<T = unknown>(args: Array<string | number>): Promise<T> {
  const cfg = getKvConfig();
  if (!cfg) {
    throw new Error("KV store is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`KV request failed (${res.status})`);
    }
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) {
      throw new Error(data.error);
    }
    return data.result as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function kvGetJson<T>(key: string): Promise<T | null> {
  const raw = await kvCommand<string | null>(["GET", key]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function kvSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const safeTtl = Math.max(60, Math.round(ttlSeconds));
  await kvCommand(["SET", key, JSON.stringify(value), "EX", safeTtl]);
}

export async function kvDel(key: string): Promise<void> {
  await kvCommand(["DEL", key]);
}

export async function kvSAdd(key: string, member: string): Promise<void> {
  await kvCommand(["SADD", key, member]);
}

export async function kvSRem(key: string, member: string): Promise<void> {
  await kvCommand(["SREM", key, member]);
}

export async function kvSMembers(key: string): Promise<string[]> {
  const res = await kvCommand<string[] | null>(["SMEMBERS", key]);
  return Array.isArray(res) ? res : [];
}
