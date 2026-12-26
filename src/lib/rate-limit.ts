interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 5000;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    if (buckets.size > MAX_BUCKETS) {
      for (const [bucketKey, bucket] of buckets.entries()) {
        if (now >= bucket.resetAt) {
          buckets.delete(bucketKey);
        }
      }
      if (buckets.size > MAX_BUCKETS) {
        const overflow = buckets.size - MAX_BUCKETS;
        let dropped = 0;
        for (const bucketKey of buckets.keys()) {
          buckets.delete(bucketKey);
          dropped += 1;
          if (dropped >= overflow) break;
        }
      }
    }
    return { ok: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (existing.count >= limit) {
    return { ok: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return { ok: true, remaining: Math.max(0, limit - existing.count), resetAt: existing.resetAt };
}

export function checkDualRateLimit(
  scope: string,
  actorId: string,
  ip: string,
  actorLimit: number,
  windowMs: number,
  ipMultiplier: number = 3
): { ok: boolean; resetAt: number } {
  const actorCheck = checkRateLimit(`${scope}:u:${actorId}`, actorLimit, windowMs);
  if (!actorCheck.ok) {
    return { ok: false, resetAt: actorCheck.resetAt };
  }
  const ipCheck = checkRateLimit(`${scope}:ip:${ip}`, actorLimit * ipMultiplier, windowMs);
  if (!ipCheck.ok) {
    return { ok: false, resetAt: ipCheck.resetAt };
  }
  return { ok: true, resetAt: actorCheck.resetAt };
}
