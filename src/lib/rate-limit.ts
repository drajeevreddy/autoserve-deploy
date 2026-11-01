/**
 * Minimal in-memory rate limiter for the auth endpoints.
 *
 * The app is a long-running Node process, so a plain Map works. Keys should be
 * `ip:purpose` or `email:purpose`; entries auto-expire and the map is trimmed
 * when it grows past its cap so it can never become a memory leak.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 10_000;

export function rateLimitReached(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    if (buckets.size > MAX_KEYS) buckets.clear();
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count++;
  return bucket.count > limit;
}

/** Record a failed attempt (or an attempt that should count from now on). */
export function recordFailure(key: string, limit: number, windowMs: number): void {
  rateLimitReached(key, limit, windowMs);
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}
