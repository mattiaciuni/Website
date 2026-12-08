import "server-only";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, max = 10, windowMs = 60_000) {
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || current.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    }
    return { ok: true, remaining: max - 1, retryAfter: 0 };
  }

  current.count += 1;
  if (current.count > max) {
    return {
      ok: false,
      remaining: 0,
      retryAfter: Math.ceil((current.resetAt - now) / 1000),
    };
  }
  return { ok: true, remaining: max - current.count, retryAfter: 0 };
}

export function rateLimitByIp(ip: string | null, action: string, max = 10, windowMs = 60_000) {
  return rateLimit(`${action}:${ip || "unknown"}`, max, windowMs);
}
