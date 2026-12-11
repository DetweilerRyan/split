// Best-effort per-instance limiter; serverless instances each keep their own window.
// The firewall rule in vercel/firewall.json is the per-IP limit across instances, though Vercel
// counts each region separately.
const MAX_KEYS = 1000;
// Shared on purpose (contained state, docs/engineering/code-design-principles.md): every request
// this instance serves counts toward its client's window, so the map outlives each request.
const hits = new Map<string, readonly number[]>();

/** Drops the keys with no hits in the window, and the oldest if every key still has some. */
function makeRoom(windowMs: number, now: number) {
  for (const [k, times] of hits) {
    if (times.every((time) => now - time >= windowMs)) hits.delete(k);
  }
  // Still full of active keys: drop the oldest rather than grow without bound.
  const oldest = hits.keys().next();
  if (hits.size >= MAX_KEYS && oldest.done !== true) hits.delete(oldest.value);
}

/**
 * Whether `key` has had `limit` hits in the last `windowMs`, counting this one if not. `now` is
 * in milliseconds on a monotonic clock, which the route passes in as `performance`: the window
 * measures only elapsed time, which a monotonic clock gives even when the system clock is set
 * back. Every caller reads the same clock, since the window compares times from other calls.
 */
export function isRateLimited(key: string, limit: number, windowMs: number, now: number): boolean {
  if (hits.size >= MAX_KEYS) makeRoom(windowMs, now);
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  const limited = recent.length >= limit;
  if (!limited) recent.push(now);
  hits.set(key, recent);
  return limited;
}
