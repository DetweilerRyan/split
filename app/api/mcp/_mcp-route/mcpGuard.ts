import { ipAddress } from '@vercel/functions';
import { z } from 'zod';

import { normalizeIp } from '@/utils/normalizeIp';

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
export type GuardMcpDeps = {
  /** A monotonic clock, whose `now()` is in milliseconds. */
  readonly clock: { readonly now: () => number };
  /** The body as text, or `null` when it's longer than `maxBytes`. */
  readonly readCapped: (request: Request, maxBytes: number) => Promise<string | null>;
  /** Whether `key` has had `limit` hits in the last `windowMs`, counting this one if not. */
  readonly isRateLimited: (key: string, limit: number, windowMs: number, now: number) => boolean;
};

/** How big a body the guard lets through, and how many tool calls a client may make in a window. */
export type GuardMcpConfig = {
  /** The longest body, in bytes, a POST may have. */
  readonly maxBodyBytes: number;
  /** How many tool calls one client may make in each window. */
  readonly limit: number;
  /** How long each window is, in milliseconds: whole seconds, as `Retry-After` gives it. */
  readonly windowMs: number;
};

/**
 * Caps POST bodies and rate limits only `tools/call`, as `config` sets. The firewall rule in
 * vercel/firewall.json limits every POST, handshake and listing included; GET streams have no
 * limit. The window runs on `deps.clock`'s time.
 */
export function guardMcp(
  handler: (request: Request) => Promise<Response> | Response,
  deps: GuardMcpDeps,
  config: GuardMcpConfig,
) {
  const { clock, readCapped, isRateLimited } = deps;
  const { maxBodyBytes, limit, windowMs } = config;
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return handler(request);

    const body = await readCapped(request, maxBodyBytes);
    if (body === null) return jsonRpcError(413, 'Request body too large');

    const rawIp = ipAddress(request);
    if (
      rawIp !== undefined &&
      rawIp !== '' &&
      hasToolCall(body) &&
      isRateLimited(normalizeIp(rawIp), limit, windowMs, clock.now())
    ) {
      return jsonRpcError(429, 'Rate limit exceeded', {
        'Retry-After': String(windowMs / 1000),
        'RateLimit-Limit': String(limit),
        'RateLimit-Remaining': '0',
        'RateLimit-Reset': String(windowMs / 1000),
      });
    }
    return handler(
      new Request(request.url, { method: request.method, headers: request.headers, body }),
    );
  };
}
