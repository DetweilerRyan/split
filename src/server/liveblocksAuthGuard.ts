import { ipAddress } from '@vercel/functions';
import { isRateLimited, normalizeIp } from './rateLimit';
import { readCapped } from './readCapped';

/** A token request names a room and a user, so a few hundred bytes are plenty. */
export const MAX_TOKEN_REQUEST_BYTES = 1024;
const LIMIT = 30;
const WINDOW_MS = 60_000;

/**
 * Caps the token route's body and rate limits it per IP, counted apart from the MCP route's
 * limit. The firewall rule in vercel/firewall.json limits both routes together, across instances.
 * Passes `handle` the body as text.
 */
export function guardLiveblocksAuth(handle: (body: string) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const body = await readCapped(request, MAX_TOKEN_REQUEST_BYTES);
    if (body === null) return new Response('Request body too large', { status: 413 });

    const rawIp = ipAddress(request);
    if (
      rawIp !== undefined &&
      rawIp !== '' &&
      isRateLimited(`liveblocks-auth ${normalizeIp(rawIp)}`, LIMIT, WINDOW_MS)
    ) {
      return new Response('Rate limit exceeded', {
        status: 429,
        headers: {
          'Retry-After': String(WINDOW_MS / 1000),
          'RateLimit-Limit': String(LIMIT),
          'RateLimit-Remaining': '0',
          'RateLimit-Reset': String(WINDOW_MS / 1000),
        },
      });
    }
    return handle(body);
  };
}
