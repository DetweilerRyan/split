import { roomPassKey } from '@/env';

import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { issueRoomToken } from '../_room-token/issueRoomToken';
import {
  type GuardTokenRequestConfig,
  type GuardTokenRequestDeps,
  guardTokenRequest,
} from '../_room-token/roomTokenGuard';
import { roomPassIssuer } from './_room-pass-route/roomPassIssuer';

// Issues the pass a phone opens a room on Convex with, as src/domain/room/roomPass.ts says. Anyone
// with a room's link gets one. No screen asks for it yet.

/** As /api/liveblocks-auth's: a few hundred bytes are plenty, and 30 requests a minute. */
const guardConfig: GuardTokenRequestConfig = {
  route: 'room-pass',
  maxBodyBytes: 1024,
  limit: 30,
  windowMs: 60_000,
};

const guardDeps: GuardTokenRequestDeps = { clock: performance, readCapped, isRateLimited };

// The route is the composition root, so it reads the environment and the clock. It reads the key
// on each request, since `next build` runs without it.
const passIssuer = roomPassIssuer({
  key: () => roomPassKey({ ROOM_PASS_PRIVATE_KEY: process.env.ROOM_PASS_PRIVATE_KEY }),
  now: () => Temporal.Now.instant().epochMilliseconds,
  subtle: crypto.subtle,
});

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardTokenRequest(request, guardDeps, guardConfig);
  if (guarded.status === 'refused') return guarded.response;
  return issueRoomToken(passIssuer, guarded.body, {
    path: new URL(request.url).pathname,
    routePath: '/api/room-pass',
    routeType: 'route',
    method: request.method,
  });
}
