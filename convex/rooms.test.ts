// @vitest-environment edge-runtime
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { type RoomId, createRoomId } from '@/domain/room/roomId';
import {
  MOST_ROOM_BYTES,
  NO_PASS,
  ROOM_EXISTS,
  ROOM_IS_TOO_LARGE,
  UPDATE_IS_INCOMPLETE,
} from '@/domain/room/roomRefusals';

import { testBackend } from './schema.testing';

type Room = { readonly roomId: string };
type Version = { readonly rev: number; readonly vector: ArrayBuffer };

const version = makeFunctionReference<'query', Room, Version>('rooms:version');
const missing = makeFunctionReference<
  'query',
  Room & { readonly vector: ArrayBuffer },
  ArrayBuffer
>('rooms:missing');
const take = makeFunctionReference<'mutation', Room & { readonly update: ArrayBuffer }, null>(
  'rooms:take',
);
const create = makeFunctionReference<'mutation', Room & { readonly update: ArrayBuffer }, null>(
  'rooms:create',
);

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** A document with `names` set under the keys of its `people` map. */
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

function peopleIn(doc: Y.Doc): unknown {
  return doc.getMap('people').toJSON();
}

/** A backend, and how a browser with a pass for a room calls it. */
function backendWith() {
  const backend = testBackend();
  /** A browser's calls to `roomId`. Each call of `browser` is another browser, with its own pass. */
  function browser(roomId: RoomId) {
    const server = backend.as(roomId);
    /** What the server sends a phone that holds `mine`, as an update. */
    async function sent(mine: Y.Doc = new Y.Doc()): Promise<Uint8Array> {
      const vector = bufferOf(Y.encodeStateVector(mine));
      return new Uint8Array(await server.query(missing, { roomId, vector }));
    }
    return {
      /** Sends all of `doc`. */
      send: async (doc: Y.Doc) =>
        server.mutation(take, { roomId, update: bufferOf(Y.encodeStateAsUpdate(doc)) }),
      take: async (update: Readonly<Uint8Array>) =>
        server.mutation(take, { roomId, update: bufferOf(update) }),
      createWith: async (update: Readonly<Uint8Array>) =>
        server.mutation(create, { roomId, update: bufferOf(update) }),
      create: async (doc: Y.Doc) =>
        server.mutation(create, { roomId, update: bufferOf(Y.encodeStateAsUpdate(doc)) }),
      sent,
      /** The room's document as a phone with nothing fetches it. */
      async fetched(): Promise<Y.Doc> {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, await sent());
        return doc;
      },
      version: async () => server.query(version, { roomId }),
    };
  }
  return { ...backend, browser };
}

describe("the server's copy of a room", () => {
  it('holds nothing for a room no phone has written to', async () => {
    const server = backendWith().browser(newRoomId());

    expect((await server.version()).rev).toBe(0);
    expect(peopleIn(await server.fetched())).toEqual({});
  });

  it('holds what phones send it, and counts each change', async () => {
    const server = backendWith().browser(newRoomId());
    const ana = docWith({ a: 'Ana' });
    await server.send(ana);
    expect((await server.version()).rev).toBe(1);

    await server.send(docWith({ b: 'Bob' }));
    expect((await server.version()).rev).toBe(2);
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('gives the state vector of what it holds', async () => {
    const server = backendWith().browser(newRoomId());
    const ana = docWith({ a: 'Ana' });
    await server.send(ana);

    const { vector } = await server.version();
    expect(new Uint8Array(vector)).toEqual(Y.encodeStateVector(ana));

    // And of what it holds after each later change.
    const both = docWith({ b: 'Bob' }, ana);
    await server.send(both);
    expect(new Uint8Array((await server.version()).vector)).toEqual(Y.encodeStateVector(both));
  });

  it('keeps each room apart', async () => {
    const backend = backendWith();
    const one = backend.browser(newRoomId());
    const other = backend.browser(newRoomId());
    await one.send(docWith({ a: 'Ana' }));

    expect(peopleIn(await other.fetched())).toEqual({});
    expect((await other.version()).rev).toBe(0);
  });

  it('sends a phone only what it lacks', async () => {
    const server = backendWith().browser(newRoomId());
    const ana = docWith({ a: 'Ana' });
    await server.send(ana);
    const both = docWith({ b: 'Bob' }, ana);
    await server.send(both);

    const forAna = await server.sent(ana);
    expect(forAna.byteLength).toBeLessThan((await server.sent()).byteLength);
    Y.applyUpdate(ana, forAna);
    expect(peopleIn(ana)).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('counts a deletion, which no state vector shows, and sends it on', async () => {
    const server = backendWith().browser(newRoomId());
    const mine = docWith({ a: 'Ana', b: 'Bob' });
    await server.send(mine);
    const theirs = await server.fetched();
    const before = await server.version();

    mine.getMap('people').delete('b');
    await server.send(mine);

    const after = await server.version();
    expect(after.rev).toBe(before.rev + 1);
    expect(new Uint8Array(after.vector)).toEqual(new Uint8Array(before.vector));
    // The phone's vector says it lacks nothing, and it's still sent what was deleted.
    Y.applyUpdate(theirs, await server.sent(theirs));
    expect(peopleIn(theirs)).toEqual({ a: 'Ana' });
  });

  it('counts nothing, and writes nothing, for what it already holds', async () => {
    const server = backendWith().browser(newRoomId());
    const ana = docWith({ a: 'Ana' });
    await server.send(ana);
    await server.send(ana);
    await server.take(Y.encodeStateAsUpdate(new Y.Doc()));

    expect((await server.version()).rev).toBe(1);
  });

  it('merges what two phones wrote without hearing each other', async () => {
    const backend = backendWith();
    const roomId = newRoomId();
    await backend.browser(roomId).send(docWith({ a: 'Ana' }));
    await backend.browser(roomId).send(docWith({ b: 'Bob' }));

    expect(peopleIn(await backend.browser(roomId).fetched())).toEqual({ a: 'Ana', b: 'Bob' });
  });
});

describe('making a room', () => {
  it('holds what it was made with', async () => {
    const server = backendWith().browser(newRoomId());
    await server.create(docWith({ a: 'Ana' }));

    expect((await server.version()).rev).toBe(1);
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana' });
  });

  it('gives the state vector of what it was made with', async () => {
    const server = backendWith().browser(newRoomId());
    const ana = docWith({ a: 'Ana' });
    await server.create(ana);

    expect(new Uint8Array((await server.version()).vector)).toEqual(Y.encodeStateVector(ana));
  });

  it('refuses an update it can’t take whole, and one too large to keep, and makes no room', async () => {
    const server = backendWith().browser(newRoomId());

    await expect(server.createWith(laterEditAlone())).rejects.toMatchObject({
      data: UPDATE_IS_INCOMPLETE,
    });
    await expect(server.create(docOf(MOST_ROOM_BYTES))).rejects.toMatchObject({
      data: ROOM_IS_TOO_LARGE,
    });
    expect((await server.version()).rev).toBe(0);
  });

  it('fails for a room that exists, and leaves it as it was', async () => {
    const server = backendWith().browser(newRoomId());
    await server.send(docWith({ a: 'Ana' }));

    await expect(server.create(docWith({ b: 'Bob' }))).rejects.toMatchObject({ data: ROOM_EXISTS });
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana' });
  });
});

describe('what the server refuses', () => {
  it('refuses an update that depends on edits it lacks, and keeps the room', async () => {
    const server = backendWith().browser(newRoomId());
    await server.send(docWith({ a: 'Ana' }));

    await expect(server.take(laterEditAlone())).rejects.toMatchObject({
      data: UPDATE_IS_INCOMPLETE,
    });
    expect((await server.version()).rev).toBe(1);
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana' });
  });

  it('refuses an update that would make the room too large to keep, and keeps the room', async () => {
    const server = backendWith().browser(newRoomId());
    await server.send(docWith({ a: 'Ana' }));

    await expect(server.send(docOf(MOST_ROOM_BYTES))).rejects.toMatchObject({
      data: ROOM_IS_TOO_LARGE,
    });
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana' });
  });

  it('takes a room of nearly the most it keeps', async () => {
    const server = backendWith().browser(newRoomId());

    await server.send(docOf(MOST_ROOM_BYTES - 4096));

    expect((await server.version()).rev).toBe(1);
  });

  it("refuses a room id that isn't one, to write or to make", async () => {
    const backend = backendWith();
    const bad = 'not a room' as RoomId;
    const server = backend.browser(bad);

    await expect(server.send(docWith({ a: 'Ana' }))).rejects.toThrow("isn't a room's id");
    await expect(server.create(docWith({ a: 'Ana' }))).rejects.toThrow("isn't a room's id");
  });

  it('refuses bytes that are no update, and keeps the room', async () => {
    const server = backendWith().browser(newRoomId());
    await server.send(docWith({ a: 'Ana' }));

    await expect(server.take(new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow();
    expect(peopleIn(await server.fetched())).toEqual({ a: 'Ana' });
    expect((await server.version()).rev).toBe(1);
  });
});

describe('a caller without a pass for the room', () => {
  const update = bufferOf(Y.encodeStateAsUpdate(docWith({ a: 'Ana' })));
  const vector = bufferOf(Y.encodeStateVector(new Y.Doc()));

  it('is refused by every function, with no pass at all', async () => {
    const { asNobody } = backendWith();
    const roomId = newRoomId();

    await expect(asNobody.query(version, { roomId })).rejects.toMatchObject({ data: NO_PASS });
    await expect(asNobody.query(missing, { roomId, vector })).rejects.toMatchObject({
      data: NO_PASS,
    });
    await expect(asNobody.mutation(take, { roomId, update })).rejects.toMatchObject({
      data: NO_PASS,
    });
    await expect(asNobody.mutation(create, { roomId, update })).rejects.toMatchObject({
      data: NO_PASS,
    });
  });

  it('is refused by every function, with a pass for another room', async () => {
    const backend = backendWith();
    const roomId = newRoomId();
    const other = backend.as(newRoomId());

    await expect(other.query(version, { roomId })).rejects.toMatchObject({ data: NO_PASS });
    await expect(other.query(missing, { roomId, vector })).rejects.toMatchObject({ data: NO_PASS });
    await expect(other.mutation(take, { roomId, update })).rejects.toMatchObject({ data: NO_PASS });
    await expect(other.mutation(create, { roomId, update })).rejects.toMatchObject({
      data: NO_PASS,
    });
  });
});
