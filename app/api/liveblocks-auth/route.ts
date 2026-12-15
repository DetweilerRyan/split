import { serverEnv } from '@/env';

import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomTokenIssuer,
} from '../_liveblocks/liveblocks';
import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { type RoomTokenGranter, issueRoomToken } from './_liveblocks-auth-route/issueRoomToken';
import {
  type GuardLiveblocksAuthConfig,
  type GuardLiveblocksAuthDeps,
  guardLiveblocksAuth,
} from './_liveblocks-auth-route/liveblocksAuthGuard';

// Issues the Liveblocks token a browser opens a room with, so the browser needs no Liveblocks key
// of its own. The owner chose tokens over the public key on #237.

// One Liveblocks call, which gives up after LIVEBLOCKS_CALL_TIMEOUT_MS, leaving time to answer.
export const maxDuration = 15;

/** How long the route's one Liveblocks call may take, well inside `maxDuration`. */
const LIVEBLOCKS_CALL_TIMEOUT_MS = 8_000;

/**
 * The guard's cap on a body, and its limit of 30 token requests a minute for each client. A token
 * request names a room and a user, so a few hundred bytes are plenty.
 */
const guardConfig: GuardLiveblocksAuthConfig = { maxBodyBytes: 1024, limit: 30, windowMs: 60_000 };

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the environment on the first request, since `next build` runs without the secret. It names each
// variable in full, so Next inlines the base URL at build time, as it does in the browser, and both
// reach the same Liveblocks server.
const tokenIssuer: RoomTokenGranter = {
  ...liveblocksRoomTokenIssuer(
    keepClientOnFirstUse(() =>
      serverEnv({
        LIVEBLOCKS_SECRET_KEY: process.env.LIVEBLOCKS_SECRET_KEY,
        NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
      }),
    ),
    LIVEBLOCKS_CALL_TIMEOUT_MS,
  ),
  isNotSetUp: isServerNotSetUp,
};

const guardDeps: GuardLiveblocksAuthDeps = {
  clock: performance,
  readCapped,
  isRateLimited,
};

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardLiveblocksAuth(request, guardDeps, guardConfig);
  if (guarded.status === 'refused') return guarded.response;
  // The route as Next names it to onRequestError, so this route's own error lines read alike.
  return issueRoomToken(tokenIssuer, guarded.body, {
    path: new URL(request.url).pathname,
    routePath: '/api/liveblocks-auth',
    routeType: 'route',
    method: request.method,
  });
}
