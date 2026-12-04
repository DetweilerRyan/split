import { serverEnv } from '@/env';
import { guardLiveblocksAuth } from '@/server/liveblocksAuthGuard';
import { liveblocksTokens } from '../_liveblocks/liveblocks';
import { issueRoomToken } from './_liveblocks-auth-route/issueRoomToken';

// Issues the Liveblocks token a browser opens a room with, so the browser needs no Liveblocks key
// of its own. The owner chose tokens over the public key on #237.
export const POST = guardLiveblocksAuth((body) =>
  issueRoomToken(() => liveblocksTokens(serverEnv()), body),
);
