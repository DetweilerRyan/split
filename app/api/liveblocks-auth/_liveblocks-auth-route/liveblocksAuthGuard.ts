import { ipAddress } from '@vercel/functions';
import { isRateLimited, type MonotonicClock, normalizeIp } from '../../_request-limits/rateLimit';
import { readCapped } from '../../_request-limits/readCapped';

/** A token request names a room and a user, so a few hundred bytes are plenty. */
export const MAX_TOKEN_REQUEST_BYTES = 1024;
const LIMIT = 30;
const WINDOW_MS = 60_000;

/** The guard's verdict on a token request: its body, as text, or the answer that refuses it. */
export type GuardedTokenRequest =
  | { readonly status: 'accepted'; readonly body: string }
  | { readonly status: 'refused'; readonly response: Response };

/**
 * Caps the token route's body and rate limits it per IP, counted apart from the MCP route's
 * limit, on `clock`'s time. The firewall rule in vercel/firewall.json limits both routes together,
 * across instances.
 */
export async function guardLiveblocksAuth(
  request: Request,
  clock: MonotonicClock,
): Promise<GuardedTokenRequest> {
  const body = await readCapped(request, MAX_TOKEN_REQUEST_BYTES);
  if (body === null) {
    return { status: 'refused', response: new Response('Request body too large', { status: 413 }) };
  }

  const rawIp = ipAddress(request);
  if (
    rawIp !== undefined &&
    rawIp !== '' &&
    isRateLimited(`liveblocks-auth ${normalizeIp(rawIp)}`, LIMIT, WINDOW_MS, clock.now())
  ) {
    return {
      status: 'refused',
      response: new Response('Rate limit exceeded', {
        status: 429,
        headers: {
          'Retry-After': String(WINDOW_MS / 1000),
          'RateLimit-Limit': String(LIMIT),
          'RateLimit-Remaining': '0',
          'RateLimit-Reset': String(WINDOW_MS / 1000),
        },
      }),
    };
  }
  return { status: 'accepted', body };
}
