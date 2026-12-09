import { guardLiveblocksAuth } from './_liveblocks-auth-route/liveblocksAuthGuard';
import { keepClientOnFirstUse, liveblocksRoomTokenIssuer } from '../_liveblocks/liveblocks';
import { issueRoomToken } from './_liveblocks-auth-route/issueRoomToken';
import { serverEnv } from '@/env';

// Issues the Liveblocks token a browser opens a room with, so the browser needs no Liveblocks key
// of its own. The owner chose tokens over the public key on #237.

// One Liveblocks call, which gives up after LIVEBLOCKS_CALL_TIMEOUT_MS, leaving time to answer.
export const maxDuration = 15;

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the environment on the first request, since `next build` runs without the secret.
const tokenIssuer = liveblocksRoomTokenIssuer(keepClientOnFirstUse(() => serverEnv(process.env)));

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardLiveblocksAuth(request, performance);
  if (guarded.status === 'refused') return guarded.response;
  return issueRoomToken(tokenIssuer, guarded.body);
}
