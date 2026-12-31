/// <reference types="vite/client" />
import presenceComponent from '@convex-dev/presence/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createParticipantId } from '@/domain/receipt/participantId';
import { createRoomId } from '@/domain/room/roomId';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

// The component has tests of its own. These check that this app's three functions reach it, what
// `list` returns, and that `heartbeat` checks what's the app's before it does. model/presence.test.ts
// has each thing it refuses.

const ana = createParticipantId(() => crypto.randomUUID());
const bob = createParticipantId(() => crypto.randomUUID());

/** A backend with the presence component, and a room on it. */
function backend() {
  const server = convexTest(schema, modules);
  presenceComponent.register(server);
  const roomId = createRoomId(() => crypto.randomUUID());
  /** A phone of `userId`'s says it's in the room, or in `inRoom`, under the component's `key`. */
  async function says(userId: string, key: string, inRoom: string = roomId) {
    return server.mutation(api.presence.heartbeat, {
      roomId: inRoom,
      userId,
      sessionId: key,
      interval: 10_000,
    });
  }
  /** Each person on the list a `roomToken` is for, and whether they're online. */
  async function here(roomToken: string) {
    const listed = await server.query(api.presence.list, { roomToken });
    return Object.fromEntries(listed.map(({ userId, online }) => [userId, online]));
  }
  return { server, roomId, says, here };
}

describe("who's in a room", () => {
  it('lists each person who says they are, once however many phones they are on', async () => {
    const { says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');
    await says(ana, 'phone 2');
    await says(bob, 'phone 3');

    expect(await here(roomToken)).toEqual({ [ana]: true, [bob]: true });
  });

  it('gives each person as the fields the component lists, and no others', async () => {
    const { server, says } = backend();
    const { roomToken } = await says(ana, 'phone 1');

    const [first] = await server.query(api.presence.list, { roomToken });

    expect(Object.keys(first ?? {}).toSorted()).toEqual(['lastDisconnected', 'online', 'userId']);
    expect(first).toMatchObject({ userId: ana, online: true });
  });

  it('no longer has a person online once their only phone leaves', async () => {
    const { server, says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');
    const { sessionToken } = await says(bob, 'phone 2');

    await server.mutation(api.presence.disconnect, { sessionToken });

    expect(await here(roomToken)).toEqual({ [ana]: true, [bob]: false });
  });

  it('keeps each room apart', async () => {
    const { says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');
    const other = await says(
      bob,
      'phone 2',
      createRoomId(() => crypto.randomUUID()),
    );

    expect(await here(roomToken)).toEqual({ [ana]: true });
    expect(await here(other.roomToken)).toEqual({ [bob]: true });
  });

  it("passes the component's key on as it came, whatever it holds", async () => {
    const { says, here } = backend();
    // The hook sends JSON today. Nothing here reads it, so text of any other form does as well.
    const { roomToken } = await says(ana, JSON.stringify(['a tab', 'a room', 'a person']));
    await says(bob, '');

    expect(await here(roomToken)).toEqual({ [ana]: true, [bob]: true });
  });

  it("counts nobody when a heartbeat isn't the app's, and says which part", async () => {
    const { roomId, says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');

    await expect(says('mallory', 'phone 2')).rejects.toThrow(
      new Error(
        `Could not count "mallory" as in room "${roomId}" every "10000" ms, under a key of 7 characters. Not what the app sends: userId.`,
      ),
    );
    expect(await here(roomToken)).toEqual({ [ana]: true });
  });
});

describe('a phone that goes quiet', () => {
  // The component takes a quiet phone off the list from a scheduled function, which runs on the
  // clock and timers Convex's test library reads. Only Vitest's fake timers move those.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is still here just under 25 seconds after it last said so, and gone just over a second later', async () => {
    const { server, says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');

    // Two and a half of the app's 10-second intervals is 25 seconds.
    vi.advanceTimersByTime(24_900);
    await server.finishInProgressScheduledFunctions();
    expect(await here(roomToken)).toEqual({ [ana]: true });

    // The component looks for quiet phones up to a second after one is due.
    vi.advanceTimersByTime(1200);
    await server.finishInProgressScheduledFunctions();
    expect(await here(roomToken)).toEqual({ [ana]: false });
  });

  it('stays here while it keeps saying so', async () => {
    const { server, says, here } = backend();
    const { roomToken } = await says(ana, 'phone 1');

    for (const _beat of [1, 2, 3, 4]) {
      vi.advanceTimersByTime(10_000);
      // oxlint-disable-next-line no-await-in-loop -- each heartbeat follows the wait before it
      await server.finishInProgressScheduledFunctions();
      // oxlint-disable-next-line no-await-in-loop -- as above
      await says(ana, 'phone 1');
    }

    expect(await here(roomToken)).toEqual({ [ana]: true });
  });
});
