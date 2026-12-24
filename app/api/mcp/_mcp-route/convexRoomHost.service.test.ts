import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, inject, it } from 'vitest';
import * as Y from 'yjs';

import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { roomPassClaims } from '@/domain/room/roomPass';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { es256PrivateKeySchema, signJwt } from '@/utils/signJwt';

import { ServerNotSetUpError, convexRoomHost } from './convexRoomHost';

// The contract with Convex's HTTP API, against a local backend with convex/'s functions deployed.

const missing = makeFunctionReference<
  'query',
  { readonly roomId: string; readonly vector: ArrayBuffer },
  ArrayBuffer
>('rooms:missing');

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

/** A pass for the room, signed with the backend's key, or with `key`. */
async function passFor(roomId: RoomId, key = inject('roomPassPrivateKey')): Promise<string> {
  const userId = createSessionUserId(() => crypto.randomUUID());
  const signing = es256PrivateKeySchema.parse(JSON.parse(key));
  return signJwt(roomPassClaims(roomId, userId, now()), signing, crypto.subtle);
}

function hostWith(changes: Partial<Parameters<typeof convexRoomHost>[0]> = {}) {
  return convexRoomHost({
    url: () => inject('convexUrl'),
    pass: passFor,
    post: (url, init) => fetch(url, init),
    timeoutMs: 8_000,
    ...changes,
  });
}

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

/** A document holding one receipt title, as one update. */
function seed(title: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getMap('meta').set('title', title);
  return Y.encodeStateAsUpdate(doc);
}

/** The room's document as a phone with a pass fetches it. */
async function fetched(roomId: RoomId): Promise<Y.Doc> {
  const client = new ConvexHttpClient(inject('convexUrl'));
  client.setAuth(await passFor(roomId));
  const vector = Y.encodeStateVector(new Y.Doc()).slice().buffer;
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(await client.query(missing, { roomId, vector })));
  return doc;
}

describe('convexRoomHost', () => {
  it('makes a room that holds the update it was given', async () => {
    const roomId = newRoomId();
    await hostWith().create(roomId, seed('Trattoria'));

    expect((await fetched(roomId)).getMap('meta').toJSON()).toEqual({ title: 'Trattoria' });
  });

  it('rejects for a room that exists, and leaves it as it was', async () => {
    const roomId = newRoomId();
    await hostWith().create(roomId, seed('Trattoria'));

    await expect(hostWith().create(roomId, seed('Bistro'))).rejects.toThrow(/already exists/);
    expect((await fetched(roomId)).getMap('meta').toJSON()).toEqual({ title: 'Trattoria' });
  });

  it('says the server isn’t set up when Convex refuses the pass it signed', async () => {
    const roomId = newRoomId();
    // A pass for another room, as one signed with a key the deployment doesn't hold is refused.
    const host = hostWith({ pass: async () => passFor(newRoomId()) });

    await expect(host.create(roomId, seed('Trattoria'))).rejects.toBeInstanceOf(
      ServerNotSetUpError,
    );
  });

  it('rejects with a timeout when Convex takes too long', async () => {
    const host = hostWith({
      post: async (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason as Error));
        }),
      timeoutMs: 50,
    });

    await expect(host.create(newRoomId(), seed('Trattoria'))).rejects.toThrow(/timeout/i);
  });
});
