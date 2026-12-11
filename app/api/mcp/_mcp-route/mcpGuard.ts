import { ipAddress } from '@vercel/functions';
import { z } from 'zod';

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

/** What the guard calls to cap a body and count a client's calls, which the route passes in. */
export type McpGuardDeps = {
  /** A monotonic clock, whose `now()` is in milliseconds. */
  readonly clock: { readonly now: () => number };
  /** The body as text, or `null` when it's longer than `maxBytes`. */
  readonly readCapped: (request: Request, maxBytes: number) => Promise<string | null>;
  /** The key a client's IP address is counted by. */
  readonly normalizeIp: (ip: string) => string;
  /** Whether `key` has had `limit` hits in the last `windowMs`, counting this one if not. */
  readonly isRateLimited: (key: string, limit: number, windowMs: number, now: number) => boolean;
};

/**
 * Caps POST bodies and rate limits only `tools/call`. The firewall rule in vercel/firewall.json
 * limits every POST, handshake and listing included; GET streams have no limit. The window runs on
 * `deps.clock`'s time.
 */
export function guardMcp(
  handler: (request: Request) => Promise<Response> | Response,
  deps: McpGuardDeps,
) {
  const { clock, readCapped, normalizeIp, isRateLimited } = deps;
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
