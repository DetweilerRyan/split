import {
  type GuardLiveblocksAuthDeps,
  guardLiveblocksAuth,
} from './_liveblocks-auth-route/liveblocksAuthGuard';
import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomTokenIssuer,
} from '../_liveblocks/liveblocks';
import { type RoomTokenGranter, issueRoomToken } from './_liveblocks-auth-route/issueRoomToken';
import { serverEnv } from '@/env';
import { isRateLimited, normalizeIp } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';

// Issues the Liveblocks token a browser opens a room with, so the browser needs no Liveblocks key
// of its own. The owner chose tokens over the public key on #237.

// One Liveblocks call, which gives up after LIVEBLOCKS_CALL_TIMEOUT_MS, leaving time to answer.
export const maxDuration = 15;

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
  ),
  isNotSetUp: isServerNotSetUp,
};

const guardDeps: GuardLiveblocksAuthDeps = {
  clock: performance,
  readCapped,
  normalizeIp,
  isRateLimited,
};

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardLiveblocksAuth(request, guardDeps);
  if (guarded.status === 'refused') return guarded.response;
  return issueRoomToken(tokenIssuer, guarded.body);
}
