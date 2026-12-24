import { createSessionUserId } from '@/domain/user/sessionUserId';
import { roomPassKey } from '@/env';

import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { roomPassIssuer } from '../_room-pass/roomPassIssuer';
import { issueRoomToken } from './_room-pass-route/issueRoomToken';
import { roomPassRoute } from './_room-pass-route/roomPassRoute';
import {
  type GuardTokenRequestConfig,
  type GuardTokenRequestDeps,
  guardTokenRequest,
} from './_room-pass-route/roomTokenGuard';

// Issues the pass a phone opens a room on Convex with, as src/domain/room/roomPass.ts says. Anyone
// with a room's link gets one. The pass is issued to an id this server keeps for the browser in a
// cookie, not to the id the browser sends.

/** A request names a room and a user, so a few hundred bytes are plenty, and 30 a minute. */
const guardConfig: GuardTokenRequestConfig = {
  route: 'room-pass',
  maxBodyBytes: 1024,
  limit: 30,
  windowMs: 60_000,
};

const guardDeps: GuardTokenRequestDeps = { clock: performance, readCapped, isRateLimited };

// The route is the composition root, so it reads the environment and the clock. It reads the key
// on each request, since `next build` runs without it.
function key() {
  return roomPassKey({ ROOM_PASS_PRIVATE_KEY: process.env.ROOM_PASS_PRIVATE_KEY });
}

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

const answer = roomPassRoute({
  key,
  passIssuer: roomPassIssuer({ key, now, subtle: crypto.subtle }),
  guard: (request) => guardTokenRequest(request, guardDeps, guardConfig),
  answerWith: (granter, body, request) =>
    issueRoomToken(granter, body, {
      path: new URL(request.url).pathname,
      routePath: '/api/room-pass',
      routeType: 'route',
      method: request.method,
    }),
  now,
  newId: () => createSessionUserId(() => crypto.randomUUID()),
  subtle: crypto.subtle,
  // Vercel serves every page over HTTPS, and sets this on each deployment.
  alwaysSecure: process.env.VERCEL === '1',
});

export async function POST(request: Request): Promise<Response> {
  return answer(request);
}
