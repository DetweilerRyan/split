import { guardLiveblocksAuth } from './_liveblocks-auth-route/liveblocksAuthGuard';
import { liveblocksRoomTokenIssuer, sharedLiveblocksClient } from '../_liveblocks/liveblocks';
import { issueRoomToken } from './_liveblocks-auth-route/issueRoomToken';

// Issues the Liveblocks token a browser opens a room with, so the browser needs no Liveblocks key
// of its own. The owner chose tokens over the public key on #237.

// One Liveblocks call, which gives up after LIVEBLOCKS_CALL_TIMEOUT_MS, leaving time to answer.
export const maxDuration = 15;

const tokenIssuer = liveblocksRoomTokenIssuer(sharedLiveblocksClient);

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardLiveblocksAuth(request);
  if (guarded.status === 'refused') return guarded.response;
  return issueRoomToken(tokenIssuer, guarded.body);
}
