/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { type RoomId, createRoomId } from '@/domain/room/roomId';

import { api } from './_generated/api';
import {
  MOST_ROOM_BYTES,
  ROOM_EXISTS,
  ROOM_IS_TOO_LARGE,
  UPDATE_IS_INCOMPLETE,
} from './model/rooms';
import schema from './schema';

// The functions under test, found from this file, as Convex's convex-test guide shows.
const modules = import.meta.glob('./**/*.ts');

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** A document with `names` set under the keys of its `people` map, on top of `from`'s. */
function docWith(names: Readonly<Record<string, string>>, from?: Y.Doc): Y.Doc {
  const doc = new Y.Doc();
  if (from !== undefined) Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
  for (const [key, name] of Object.entries(names)) doc.getMap('people').set(key, name);
  return doc;
}

/** A document whose one value takes about `bytes` bytes. */
function docOf(bytes: number): Y.Doc {
  return docWith({ big: 'x'.repeat(bytes) });
}

/** A phone's second edit without its first, which no document that lacks the first can take. */
function laterEditAlone(): Uint8Array {
  const doc = docWith({ a: 'Ana' });
  const before = Y.encodeStateVector(doc);
  doc.getMap('people').set('b', 'Bob');
  return Y.encodeStateAsUpdate(doc, before);
}

/** A backend, and a room on it as a phone calls it. */
function backend() {
  const server = convexTest(schema, modules);
  function room(roomId: RoomId = newRoomId()) {
    async function stored(): Promise<ArrayBuffer | null> {
      return server.query(api.rooms.get, { roomId });
    }
    return {
      stored,
      /** The people in the room's document, as a phone that fetches it reads them. */
      async people(): Promise<unknown> {
        const doc = new Y.Doc();
        const bytes = await stored();
        if (bytes !== null) Y.applyUpdate(doc, new Uint8Array(bytes));
        return doc.getMap('people').toJSON();
      },
      push: async (update: Readonly<Uint8Array>) =>
        server.mutation(api.rooms.push, { roomId, update: bufferOf(update) }),
      /** Sends all of `doc`. */
      send: async (doc: Y.Doc) =>
        server.mutation(api.rooms.push, { roomId, update: bufferOf(Y.encodeStateAsUpdate(doc)) }),
      create: async (update: Readonly<Uint8Array>) =>
        server.mutation(api.rooms.create, { roomId, update: bufferOf(update) }),
    };
  }
  return { room };
}

describe('a room nothing was written to', () => {
  it('has no document', async () => {
    expect(await backend().room().stored()).toBeNull();
  });
});

describe('what phones send', () => {
  it('is merged into one document, whichever phone sent it', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));
    await room.send(docWith({ b: 'Bob' }));

    expect(await room.people()).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('takes a deletion', async () => {
    const room = backend().room();
    const doc = docWith({ a: 'Ana', b: 'Bob' });
    await room.send(doc);
    doc.getMap('people').delete('b');
    await room.send(doc);

    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('takes only the part a phone knows the server lacks', async () => {
    const room = backend().room();
    const doc = docWith({ a: 'Ana' });
    await room.send(doc);
    const held = (await room.stored()) ?? new ArrayBuffer(0);
    doc.getMap('people').set('b', 'Bob');

    await room.push(
      Y.encodeStateAsUpdate(doc, Y.encodeStateVectorFromUpdate(new Uint8Array(held))),
    );

    expect(await room.people()).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('is left as it was by what it holds already', async () => {
    const room = backend().room();
    const doc = docWith({ a: 'Ana' });
    await room.send(doc);
    const before = await room.stored();

    await room.send(doc);

    // As bytes: Vitest finds any two `ArrayBuffer`s equal.
    expect(new Uint8Array((await room.stored()) ?? [])).toEqual(new Uint8Array(before ?? []));
  });

  it('makes no room from an update that holds nothing', async () => {
    const room = backend().room();

    await room.send(new Y.Doc());

    expect(await room.stored()).toBeNull();
  });

  it('keeps each room apart', async () => {
    const { room } = backend();
    const [one, other] = [room(), room()];
    await one.send(docWith({ a: 'Ana' }));

    expect(await other.stored()).toBeNull();
  });
});

describe('making a room', () => {
  it('holds what it was made with', async () => {
    const room = backend().room();
    await room.create(Y.encodeStateAsUpdate(docWith({ a: 'Ana' })));

    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('holds the merged document, not the bytes it was sent', async () => {
    const room = backend().room();
    // A phone that kept what it deleted sends more than the room needs to hold.
    const phone = new Y.Doc({ gc: false });
    phone.getMap('people').set('big', 'x'.repeat(10_000));
    phone.getMap('people').delete('big');
    const update = Y.encodeStateAsUpdate(phone);

    await room.create(update);

    expect(update.byteLength).toBeGreaterThan(10_000);
    expect((await room.stored())?.byteLength).toBeLessThan(1000);
  });

  it('makes an empty room from an empty document', async () => {
    const room = backend().room();
    await room.create(Y.encodeStateAsUpdate(new Y.Doc()));

    expect(await room.stored()).not.toBeNull();
    expect(await room.people()).toEqual({});
  });

  it('fails for a room that exists, and leaves it as it was', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));

    await expect(room.create(Y.encodeStateAsUpdate(docWith({ b: 'Bob' })))).rejects.toMatchObject({
      data: ROOM_EXISTS,
    });
    expect(await room.people()).toEqual({ a: 'Ana' });
  });
});

describe('what the server refuses', () => {
  it("refuses a room id that isn't one, to write or to make, naming it and what it stopped", async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- an id no room has, which only a cast can pass for one.
    const room = backend().room('not a room' as RoomId);
    const update = Y.encodeStateAsUpdate(docWith({ a: 'Ana' }));

    await expect(room.push(update)).rejects.toThrow(
      new Error('Could not push to room "not a room": it is not a room id.'),
    );
    await expect(room.create(update)).rejects.toThrow(
      new Error('Could not make room "not a room": it is not a room id.'),
    );
    expect(await room.stored()).toBeNull();
  });

  it('refuses bytes that are no update, and keeps the room', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));

    await expect(room.push(new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow();
    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('refuses an update that depends on edits it lacks, and keeps the room', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));

    await expect(room.push(laterEditAlone())).rejects.toMatchObject({
      data: UPDATE_IS_INCOMPLETE,
    });
    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('refuses an update only part of which it can take, and keeps none of it', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));

    await expect(
      room.push(Y.mergeUpdates([Y.encodeStateAsUpdate(docWith({ z: 'Zed' })), laterEditAlone()])),
    ).rejects.toMatchObject({ data: UPDATE_IS_INCOMPLETE });
    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('refuses a deletion of what it lacks, and keeps the room', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));
    // A phone adds Bob and deletes him, and sends only the deletion.
    const doc = docWith({ b: 'Bob' });
    const before = Y.encodeStateVector(doc);
    doc.getMap('people').delete('b');
    const deletion = Y.encodeStateAsUpdate(doc, before);

    await expect(room.push(deletion)).rejects.toMatchObject({ data: UPDATE_IS_INCOMPLETE });
    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('refuses the small update that takes a room past the most it keeps', async () => {
    const room = backend().room();
    const half = Math.ceil(MOST_ROOM_BYTES / 2);
    await room.send(docWith({ first: 'x'.repeat(half) }));

    await expect(room.send(docWith({ second: 'x'.repeat(half) }))).rejects.toMatchObject({
      data: ROOM_IS_TOO_LARGE,
    });
    expect(Object.keys((await room.people()) ?? {})).toEqual(['first']);
  });

  it('refuses an update that would make the room too large to keep, and keeps the room', async () => {
    const room = backend().room();
    await room.send(docWith({ a: 'Ana' }));

    await expect(room.send(docOf(MOST_ROOM_BYTES))).rejects.toMatchObject({
      data: ROOM_IS_TOO_LARGE,
    });
    expect(await room.people()).toEqual({ a: 'Ana' });
  });

  it('takes a room of nearly the most it keeps', async () => {
    const room = backend().room();
    await room.send(docOf(MOST_ROOM_BYTES - 4096));

    expect(await room.stored()).not.toBeNull();
  });

  it('makes no room from an update it refuses', async () => {
    const room = backend().room();

    await expect(room.create(laterEditAlone())).rejects.toMatchObject({
      data: UPDATE_IS_INCOMPLETE,
    });
    await expect(room.create(Y.encodeStateAsUpdate(docOf(MOST_ROOM_BYTES)))).rejects.toMatchObject({
      data: ROOM_IS_TOO_LARGE,
    });
    expect(await room.stored()).toBeNull();
  });
});
