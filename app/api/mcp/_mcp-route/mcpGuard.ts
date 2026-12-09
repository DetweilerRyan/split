import { ipAddress } from '@vercel/functions';
import { z } from 'zod';
import { isRateLimited, type MonotonicClock, normalizeIp } from '../../_request-limits/rateLimit';
import { readCapped } from '../../_request-limits/readCapped';

export const MAX_BODY_BYTES = 64 * 1024;
const LIMIT = 30;
const WINDOW_MS = 60_000;
/** A JSON-RPC message calling a tool. */
const toolCall = z.object({ method: z.literal('tools/call') });

function jsonRpcError(
  status: number,
  message: string,
  headers: Readonly<Record<string, string>> = {},
) {
  return new Response(
    JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }),
    {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    },
  );
}

function hasToolCall(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body);
    return (Array.isArray(parsed) ? parsed : [parsed]).some(
      (message) => toolCall.safeParse(message).success,
    );
  } catch {
    return false;
  }
}

/**
 * Caps POST bodies and rate limits only `tools/call`. The firewall rule in vercel/firewall.json
 * limits every POST, handshake and listing included; GET streams have no limit. The window runs on
 * `clock`'s time.
 */
export function guardMcp(
  handler: (request: Request) => Promise<Response> | Response,
  clock: MonotonicClock,
) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return handler(request);

    const body = await readCapped(request, MAX_BODY_BYTES);
    if (body === null) return jsonRpcError(413, 'Request body too large');

    const rawIp = ipAddress(request);
    if (
      rawIp !== undefined &&
      rawIp !== '' &&
      hasToolCall(body) &&
      isRateLimited(normalizeIp(rawIp), LIMIT, WINDOW_MS, clock.now())
    ) {
      return jsonRpcError(429, 'Rate limit exceeded', {
        'Retry-After': String(WINDOW_MS / 1000),
        'RateLimit-Limit': String(LIMIT),
        'RateLimit-Remaining': '0',
        'RateLimit-Reset': String(WINDOW_MS / 1000),
      });
    }
    return handler(
      new Request(request.url, { method: request.method, headers: request.headers, body }),
    );
  };
}
