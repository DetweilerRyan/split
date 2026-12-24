// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import presenceComponent from '@convex-dev/presence/test';
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

// The component has tests of its own. These check that this app's three functions reach it.

/** A backend with the presence component, and a room on it. */
function backend() {
  const server = convexTest(schema, modules);
  presenceComponent.register(server);
  const roomId = createRoomId(() => crypto.randomUUID());
  /** A phone of `userId`'s says it's in the room. */
  async function says(userId: string, sessionId: string) {
    return server.mutation(api.presence.heartbeat, { roomId, userId, sessionId, interval: 10_000 });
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

  it('no longer has a person online once their only phone leaves', async () => {
    const { server, says, here } = backend();
    const { roomToken } = await says('ana', 'phone 1');
    const { sessionToken } = await says('bob', 'phone 2');

    await server.mutation(api.presence.disconnect, { sessionToken });

    expect(await here(roomToken)).toEqual({ ana: true, bob: false });
  });

  it("refuses a room id that isn't one", async () => {
    const { server } = backend();

    await expect(
      server.mutation(api.presence.heartbeat, {
        roomId: 'not a room',
        userId: 'ana',
        sessionId: 'phone 1',
        interval: 10_000,
      }),
    ).rejects.toThrow("isn't a room's id");
  });
});
