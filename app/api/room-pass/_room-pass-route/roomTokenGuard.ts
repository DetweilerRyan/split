import { ipAddress } from '@vercel/functions';

import { normalizeIp } from '@/utils/normalizeIp';

/** The guard's verdict on a token request: its body, as text, or the answer that refuses it. */
export type GuardedTokenRequest =
  | { readonly status: 'accepted'; readonly body: string }
  | { readonly status: 'refused'; readonly response: Response };

/** What the guard calls to cap a body and count a client's requests, which the route passes in. */
export type GuardTokenRequestDeps = {
  /** A monotonic clock, whose `now()` is in milliseconds. */
  readonly clock: { readonly now: () => number };
  /** The body as text, or `null` when it's longer than `maxBytes`. */
  readonly readCapped: (request: Request, maxBytes: number) => Promise<string | null>;
  /** Whether `key` has had `limit` hits in the last `windowMs`, counting this one if not. */
  readonly isRateLimited: (key: string, limit: number, windowMs: number, now: number) => boolean;
};

/** How big a token request the guard lets through, and how many a client may send in a window. */
export type GuardTokenRequestConfig = {
  /** The route's name, which its requests are counted under. */
  readonly route: string;
  /** The longest body, in bytes, a token request may have. */
  readonly maxBodyBytes: number;
  /** How many token requests one client may send in each window. */
  readonly limit: number;
  /** How long each window is, in milliseconds: whole seconds, as `Retry-After` gives it. */
  readonly windowMs: number;
};

/**
 * Caps a token route's body and rate limits it per IP, as `config` sets, counted apart from other
 * routes' limits, on `deps.clock`'s time. The firewall rule in vercel/firewall.json limits them all
 * together, across instances.
 */
export async function guardTokenRequest(
  request: Request,
  deps: GuardTokenRequestDeps,
  config: GuardTokenRequestConfig,
): Promise<GuardedTokenRequest> {
  const { clock, readCapped, isRateLimited } = deps;
  const { route, maxBodyBytes, limit, windowMs } = config;
  const body = await readCapped(request, maxBodyBytes);
  if (body === null) {
    return { status: 'refused', response: new Response('Request body too large', { status: 413 }) };
  }

  const rawIp = ipAddress(request);
  if (
    rawIp !== undefined &&
    rawIp !== '' &&
    isRateLimited(`${route} ${normalizeIp(rawIp)}`, limit, windowMs, clock.now())
  ) {
    return {
      status: 'refused',
      response: new Response('Rate limit exceeded', {
        status: 429,
        headers: {
          'Retry-After': String(windowMs / 1000),
          'RateLimit-Limit': String(limit),
          'RateLimit-Remaining': '0',
          'RateLimit-Reset': String(windowMs / 1000),
        },
      }),
    };
  }
  return { status: 'accepted', body };
}
