/// <reference types="vite/client" />
import presenceComponent from '@convex-dev/presence/test';
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

// The component has tests of its own. These check that this app's three functions reach it, what
// `list` returns, and what `heartbeat` refuses before it does.

/** A backend with the presence component, and a room on it. */
function backend() {
  const server = convexTest(schema, modules);
  presenceComponent.register(server);
  const roomId = createRoomId(() => crypto.randomUUID());
  /** A phone of `userId`'s says it's in the room, or in `inRoom`. */
  async function says(userId: string, sessionId: string, inRoom: string = roomId) {
    return server.mutation(api.presence.heartbeat, {
      roomId: inRoom,
      userId,
      sessionId,
      interval: 10_000,
    });
  }
  /** Each person on the list a `roomToken` is for and whether they're online, by name. */
  async function here(roomToken: string) {
    const listed = await server.query(api.presence.list, { roomToken });
    return Object.fromEntries(listed.map(({ userId, online }) => [userId, online]));
  }
  return { server, says, here };
}

describe("who's in a room", () => {
  it('lists each person who says they are, once however many phones they are on', async () => {
    const { says, here } = backend();
    const { roomToken } = await says('ana', 'phone 1');
    await says('ana', 'phone 2');
    await says('bob', 'phone 3');

    expect(await here(roomToken)).toEqual({ ana: true, bob: true });
  });

  it('gives each person as the fields the component lists, and no others', async () => {
    const { server, says } = backend();
    const { roomToken } = await says('ana', 'phone 1');

    const [ana] = await server.query(api.presence.list, { roomToken });

    expect(Object.keys(ana ?? {}).toSorted()).toEqual(['lastDisconnected', 'online', 'userId']);
    expect(ana).toMatchObject({ userId: 'ana', online: true });
  });

  it('no longer has a person online once their only phone leaves', async () => {
    const { server, says, here } = backend();
    const { roomToken } = await says('ana', 'phone 1');
    const { sessionToken } = await says('bob', 'phone 2');

    await server.mutation(api.presence.disconnect, { sessionToken });

    expect(await here(roomToken)).toEqual({ ana: true, bob: false });
  });

  it('keeps each room apart', async () => {
    const { says, here } = backend();
    const { roomToken } = await says('ana', 'phone 1');
    const other = await says(
      'bob',
      'phone 2',
      createRoomId(() => crypto.randomUUID()),
    );

    expect(await here(roomToken)).toEqual({ ana: true });
    expect(await here(other.roomToken)).toEqual({ bob: true });
  });

  it.each([0, -10_000, 999, 60_001, Infinity, NaN])(
    'refuses a heartbeat every %d milliseconds, which would harm every room, naming it and what is allowed',
    async (interval) => {
      const { server } = backend();
      const roomId = createRoomId(() => crypto.randomUUID());

      await expect(
        server.mutation(api.presence.heartbeat, {
          roomId,
          userId: 'ana',
          sessionId: 'phone 1',
          interval,
        }),
      ).rejects.toThrow(
        new Error(
          `Could not count a phone as in room "${roomId}": the interval "${String(interval)}" is not between 1000 and 60000 milliseconds.`,
        ),
      );
    },
  );

  it.each([
    ['user id', { userId: 'a'.repeat(301), sessionId: 'phone 1' }],
    ['session id', { userId: 'ana', sessionId: 'p'.repeat(412) }],
  ])('refuses a %s too long to keep, giving its length and not the id', async (name, ids) => {
    const { server } = backend();
    const roomId = createRoomId(() => crypto.randomUUID());
    const length = Math.max(ids.userId.length, ids.sessionId.length);

    await expect(
      server.mutation(api.presence.heartbeat, { roomId, ...ids, interval: 10_000 }),
    ).rejects.toThrow(
      new Error(
        `Could not count a phone as in room "${roomId}": its ${name} is ${String(length)} characters, and the most is 300.`,
      ),
    );
  });

  it('takes the longest ids and the shortest and longest intervals it allows', async () => {
    const { server } = backend();
    const roomId = createRoomId(() => crypto.randomUUID());
    const ids = { userId: 'a'.repeat(300), sessionId: 'p'.repeat(300) };

    await server.mutation(api.presence.heartbeat, { roomId, ...ids, interval: 1000 });
    const { roomToken } = await server.mutation(api.presence.heartbeat, {
      roomId,
      ...ids,
      interval: 60_000,
    });

    expect(await server.query(api.presence.list, { roomToken })).toHaveLength(1);
  });

  it.each([
    ['not a room', '"not a room"'],
    // Anyone may call this with anything, so a long value is cut, and its length given.
    ['x'.repeat(5000), `"${'x'.repeat(80)}…" (5000 characters)`],
  ])("refuses a room id that isn't one, naming it", async (roomId, named) => {
    const { server } = backend();

    await expect(
      server.mutation(api.presence.heartbeat, {
        roomId,
        userId: 'ana',
        sessionId: 'phone 1',
        interval: 10_000,
      }),
    ).rejects.toThrow(
      new Error(`Could not count a phone as in room ${named}: it is not a room id.`),
    );
  });
});
