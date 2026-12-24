import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { LAST_PASS_HEADER } from '@/domain/room/roomPass';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { roomPassKey } from '@/env';

import { newRoomPassKeys } from '../../../scripts/room-pass-keys';
import { readCapped } from '../_request-limits/readCapped';
import { roomPassIssuer } from '../_room-pass/roomPassIssuer';
import { issueRoomToken } from './_room-pass-route/issueRoomToken';
import { roomPassRoute } from './_room-pass-route/roomPassRoute';
import { guardTokenRequest } from './_room-pass-route/roomTokenGuard';

// The route's parts, joined as route.ts joins them, with a key made here: route.ts reads its own
// from the environment. The parts have tests of their own. These check the joining, which alone
// decides whose id a pass carries.

const room = 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666';
const otherRoom = 'urn:split:room:3f2b1c4d-1111-4222-8333-000000000000';

function newId() {
  return createSessionUserId(() => crypto.randomUUID());
}

/** Called for each request that counts towards its sender's limit. */
const counted = vi.fn<() => boolean>(() => false);

const key = roomPassKey({ ROOM_PASS_PRIVATE_KEY: newRoomPassKeys().privateKey });
function now() {
  return 1_800_000_000_000;
}
const POST = roomPassRoute({
  key: () => key,
  passIssuer: roomPassIssuer({ key: () => key, now, subtle: crypto.subtle }),
  guard: (request) =>
    guardTokenRequest(
      request,
      { clock: performance, readCapped, isRateLimited: counted },
      { route: 'room-pass', maxBodyBytes: 1024, limit: 30, windowMs: 60_000 },
    ),
  answerWith: (granter, body, request) =>
    issueRoomToken(granter, body, {
      path: new URL(request.url).pathname,
      routePath: '/api/room-pass',
      routeType: 'route',
      method: request.method,
    }),
  now,
  newId,
  subtle: crypto.subtle,
  alwaysSecure: false,
});

/** Asks the route for a pass to the room under `userId`, with `headers`. */
async function ask(userId: string, headers: Readonly<Record<string, string>> = {}, forRoom = room) {
  const answer = await POST(
    new Request('https://split.example/api/room-pass', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ room: forRoom, userId }),
    }),
  );
  const body: unknown = await answer.json().catch(() => null);
  const pass = z.object({ token: z.string() }).safeParse(body).data?.token;
  const claims: unknown =
    pass === undefined
      ? null
      : JSON.parse(atob(pass.split('.')[1]?.replaceAll('-', '+').replaceAll('_', '/') ?? ''));
  return {
    status: answer.status,
    pass,
    sub: z.object({ sub: z.string() }).safeParse(claims).data?.sub,
    cookie: answer.headers.get('set-cookie')?.split(';')[0],
    setCookie: answer.headers.get('set-cookie'),
  };
}

describe('roomPassRoute', () => {
  it('issues a pass to an id of its own choosing, never the one the browser asks under', async () => {
    const [asked, other] = [newId(), newId()];
    const first = await ask(asked);
    const second = await ask(other);

    expect(first.status).toBe(200);
    expect(first.sub).toMatch(/^urn:split:user:session:/);
    expect([asked, other]).not.toContain(first.sub);
    expect(second.sub).not.toBe(first.sub);
  });

  it('issues a browser that sends its cookie back the same id, whatever id it asks under', async () => {
    const first = await ask(newId());
    const again = await ask(newId(), { cookie: first.cookie ?? '' });

    expect(again.sub).toBe(first.sub);
    expect(again.setCookie).toMatch(/^__Secure-split-pass-holder=.*Max-Age=31536000.*; Secure$/);
  });

  it('issues a browser that keeps no cookie the id on the last pass it sends', async () => {
    const first = await ask(newId());
    const again = await ask(newId(), { [LAST_PASS_HEADER]: first.pass ?? '' });

    expect(again.sub).toBe(first.sub);
  });

  it('issues a new id to a browser that sends a pass for another room', async () => {
    const first = await ask(newId());
    const other = await ask(newId(), { [LAST_PASS_HEADER]: first.pass ?? '' }, otherRoom);

    expect(other.sub).not.toBe(first.sub);
  });

  it('refuses a request from a page of another site, and gives it no cookie', async () => {
    counted.mockClear();
    const refused = await ask(newId(), { 'sec-fetch-site': 'cross-site' });

    expect([refused.status, refused.pass, refused.setCookie]).toStrictEqual([403, undefined, null]);
    // Another site's page can't use up a visitor's passes.
    expect(counted).not.toHaveBeenCalled();
  });

  it('gives no cookie with a refusal', async () => {
    const refused = await ask('not an id');

    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.setCookie).toBeNull();
  });
});
