import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RoomId } from '@/domain/room/roomId';
import type { SessionUserId } from '@/domain/user/sessionUserId';

import { type RoomTokenGranter, issueRoomToken } from './issueRoomToken';

const roomId = 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666';
const userId = 'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000';
const route = {
  path: '/api/room-pass',
  routePath: '/api/room-pass',
  routeType: 'route',
  method: 'POST',
} as const;

/** The error an issuer rejects with when the server isn't set up to issue tokens. */
class NotSetUpError extends Error {
  override readonly name = 'NotSetUpError';
}

/**
 * A token issuer in memory, keeping the contract the route relies on: a token names the room
 * and user it was issued for. Each issued token is recorded; `refusal` makes every issue reject.
 * `isNotSetUp` says which refusals mean the server isn't set up: a `NotSetUpError`, unless given.
 */
function fakeTokenIssuer(
  refusal?: Error,
  isNotSetUp: RoomTokenGranter['isNotSetUp'] = (error) => error instanceof NotSetUpError,
) {
  const issued: { readonly roomId: RoomId; readonly userId: SessionUserId }[] = [];
  const tokenIssuer: RoomTokenGranter = {
    issue: (room, user) => {
      if (refusal !== undefined) return Promise.reject(refusal);
      issued.push({ roomId: room, userId: user });
      return Promise.resolve(`token for ${user} in ${room}`);
    },
    isNotSetUp,
  };
  return { issued, tokenIssuer };
}

/** The one line `console.error` was called with, from a spy's `calls`, parsed as JSON. */
function loggedLine(calls: readonly (readonly unknown[])[]): unknown {
  expect(calls).toHaveLength(1);
  const line: unknown = calls[0]?.[0];
  expect(typeof line === 'string' && !line.includes('\n')).toBe(true);
  return JSON.parse(String(line));
}

function body(request: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(request);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('issuing a room token', () => {
  it('answers with a token for the room and user the browser names', async () => {
    const { issued, tokenIssuer } = fakeTokenIssuer();

    const response = await issueRoomToken(tokenIssuer, body({ room: roomId, userId }), route);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toStrictEqual({ token: `token for ${userId} in ${roomId}` });
    expect(issued).toStrictEqual([{ roomId, userId }]);
  });

  it.each([
    ['a room that is no SplitSmart room id', { room: 'someone-elses-room', userId }],
    ['a room prefix pattern', { room: 'urn:split:room:*', userId }],
    ['a room id in the form the app made before UUIDs', { room: 'split-k3x9', userId }],
    ['a room id in upper case', { room: roomId.toUpperCase(), userId }],
    ['no room', { userId }],
    ['a bad room and a bad user id, judged by the room', { room: 'x', userId: 'anonymous' }],
  ])('refuses %s as forbidden, issuing nothing', async (_label, request) => {
    const { issued, tokenIssuer } = fakeTokenIssuer();

    const response = await issueRoomToken(tokenIssuer, body(request), route);

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("That isn't a SplitSmart room id.");
    expect(issued).toStrictEqual([]);
  });

  it.each([
    ['a user id that is no session user id', body({ room: roomId, userId: 'anonymous' }), 'user'],
    ['no user id', body({ room: roomId }), 'user'],
    ['a body that is not JSON', 'room=x', 'form'],
    ['a JSON body that is not an object', '"x"', 'form'],
  ])('refuses %s as a bad request, issuing nothing', async (_label, request, problem) => {
    const { issued, tokenIssuer } = fakeTokenIssuer();

    const response = await issueRoomToken(tokenIssuer, request, route);

    expect(response.status).toBe(400);
    expect(await response.text()).toBe(
      problem === 'user'
        ? "That isn't a session user id, urn:split:user:session:<uuid>."
        : 'Send JSON of the form {"room": "<room id>", "userId": "<user id>"}.',
    );
    expect(issued).toStrictEqual([]);
  });

  it("answers that the server isn't set up, and logs why, when it has no key to sign with", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const missing = new NotSetUpError('ROOM_PASS_PRIVATE_KEY must be the private key');
    const { tokenIssuer } = fakeTokenIssuer(missing);

    const response = await issueRoomToken(tokenIssuer, body({ room: roomId, userId }), route);

    expect(response.status).toBe(500);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe("SplitSmart's server isn't set up to open rooms.");
    expect(loggedLine(error.mock.calls)).toMatchObject({
      name: 'NotSetUpError',
      message: 'ROOM_PASS_PRIVATE_KEY must be the private key',
      ...route,
      details: { roomId, userId },
    });
  });

  it("answers that the server isn't set up, and logs why, for any refusal of an issuer that calls each one that", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // As the pass issuer does: signing calls no service, so only its key can fail it.
    const { tokenIssuer } = fakeTokenIssuer(new Error('refused'), () => true);

    const response = await issueRoomToken(tokenIssuer, body({ room: roomId, userId }), route);

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("SplitSmart's server isn't set up to open rooms.");
    expect(loggedLine(error.mock.calls)).toMatchObject({
      name: 'Error',
      message: 'refused',
      ...route,
      details: { roomId, userId },
    });
  });

  it('answers that the server can be tried again, and logs why, when it issues no token', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const unreachable = new Error('fetch failed');
    const { tokenIssuer } = fakeTokenIssuer(unreachable);

    const response = await issueRoomToken(tokenIssuer, body({ room: roomId, userId }), route);

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe("The server couldn't issue a token. Try again.");
    expect(loggedLine(error.mock.calls)).toMatchObject({
      name: 'Error',
      message: 'fetch failed',
      ...route,
      details: { roomId, userId },
    });
  });
});
