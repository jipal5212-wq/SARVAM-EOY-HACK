export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

const buckets = new Map<string, number[]>();

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= limit) {
    buckets.set(key, active);
    const oldest = active[0] ?? now;
    return {
      ok: false,
      remaining: 0,
      resetAt: oldest + windowMs,
    };
  }

  active.push(now);
  buckets.set(key, active);

  if (buckets.size > 5000) {
    for (const [bucketKey, timestamps] of buckets.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        buckets.delete(bucketKey);
      }
    }
  }

  return {
    ok: true,
    remaining: Math.max(0, limit - active.length),
    resetAt: now + windowMs,
  };
}
