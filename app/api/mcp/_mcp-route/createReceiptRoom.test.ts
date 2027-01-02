import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import * as Y from 'yjs';

import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import type { RoomId } from '@/domain/room/roomId';
import { parseRoomPath } from '@/domain/room/roomPath';
import { personIdsInTurn } from '@/sync/receiptStore.testing';
import { seedUpdate } from '@/sync/seedCodec';

import { ServerNotSetUpError } from '../../_liveblocks/liveblocks';
import {
  type RoomHost,
  createReceiptRoom,
  receiptRoomOutputSchema,
  receiptRoomToolDescription,
} from './createReceiptRoom';

const origin = 'https://split.example';
const route = {
  path: '/api/mcp',
  routePath: '/api/mcp',
  routeType: 'route',
  method: 'POST',
} as const;
const uuids = ['3f2b1c4d-1111-4222-8333-444455556666', '9a8b7c6d-5555-4666-9777-888899990000'];

/** A fake UUID source, giving `uuids` one per call, in turn. */
function uuidsInTurn() {
  let next = 0;
  return () => uuids[next++] ?? '';
}

/** A fake UUID source that makes the same one each time, for a test that makes one room. */
function aUUID() {
  return '3f2b1c4d-1111-4222-8333-444455556666';
}
const seed: ReceiptSeed = receiptSeedSchema.parse({
  title: 'Taverna',
  total: 2,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: ['Ana'],
  items: [{ id: 'item-0', name: 'Pane', en: 'Bread', eur: 2 }],
});

/** Which of Liveblocks' calls refuse, and the error, or its message, each refuses with. */
type Refusal = string | Error;
type Refusals = { readonly create?: Refusal; readonly write?: Refusal; readonly delete?: Refusal };

function refused(refusal: Refusal): Promise<never> {
  return Promise.reject(typeof refusal === 'string' ? new Error(refusal) : refusal);
}

/**
 * A room provisioner in memory, keeping the contract the route relies on: creating a room that
 * exists, or writing to one that doesn't, is refused, as Liveblocks refuses it.
 */
function fakeProvisioner(refusals: Refusals = {}) {
  const docs = new Map<RoomId, Y.Doc>();
  const provisioner: RoomHost = {
    create: (roomId) => {
      if (refusals.create !== undefined) return refused(refusals.create);
      if (docs.has(roomId)) return Promise.reject(new Error(`Room ${roomId} already exists`));
      docs.set(roomId, new Y.Doc());
      return Promise.resolve();
    },
    write: (roomId, update) => {
      if (refusals.write !== undefined) return refused(refusals.write);
      const doc = docs.get(roomId);
      if (doc === undefined) return Promise.reject(new Error(`Room ${roomId} not found`));
      Y.applyUpdate(doc, update);
      return Promise.resolve();
    },
    delete: (roomId) => {
      if (refusals.delete !== undefined) return refused(refusals.delete);
      docs.delete(roomId);
      return Promise.resolve();
    },
    isNotSetUp: (error) => error instanceof ServerNotSetUpError,
  };
  return { docs, provisioner };
}

/**
 * What `console.error` is called with for the rest of the test, each call's arguments in turn. It
 * keeps the lines out of the run's output, and puts `console.error` back when the test ends.
 */
function errorLog(): readonly (readonly unknown[])[] {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  onTestFinished(() => {
    error.mockRestore();
  });
  return error.mock.calls;
}

/** Each line `console.error` was called with, parsed as JSON: one line to a call. */
function loggedLines(calls: readonly (readonly unknown[])[]): readonly unknown[] {
  return calls.map(([line]) => {
    expect(typeof line === 'string' && !line.includes('\n')).toBe(true);
    return JSON.parse(String(line)) as unknown;
  });
}

describe("the tool's output schema", () => {
  // The agent reads the description to know what it may do with the link and who it may share it with.
  it('tells the agent that anyone with the link can open it and claim items', () => {
    expect(
      receiptRoomOutputSchema['~standard'].jsonSchema.output({ target: 'draft-2020-12' }),
    ).toMatchObject({
      properties: {
        roomUrl: {
          description: 'The new room. Anyone with this link can open it and claim items.',
        },
      },
      required: ['roomUrl'],
    });
  });
});

describe("the tool's description", () => {
  // An agent that retypes the link can change a character, and the link then opens no room.
  it('asks the agent to give the user the link exactly as returned, pointing to roomUrl', () => {
    expect(receiptRoomToolDescription).toContain(
      'Give the user the link exactly as returned in structuredContent.roomUrl, copied character for character: never retype, shorten or rebuild it',
    );
  });
});

describe('creating a receipt room', () => {
  it('creates a room holding the receipt, and answers with its link as text and as structured content', async () => {
    const { docs, provisioner } = fakeProvisioner();

    const result = await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );
    const [room] = [...docs];
    assert(room !== undefined && docs.size === 1, 'one room was created');
    const [roomId, doc] = room;
    const roomUrl = new URL(receiptRoomOutputSchema.parse(result.structuredContent).roomUrl);
    expect(result).toStrictEqual({
      content: [
        {
          type: 'text',
          text: `Receipt room link (anyone with it can open it): ${roomUrl.href}\nGive the user this link exactly as it is here and in structuredContent.roomUrl, copied character for character. Never retype, shorten or rebuild it: a link with one character changed doesn't open this room.`,
        },
      ],
      structuredContent: { roomUrl: roomUrl.href },
    });
    expect(roomUrl.origin).toBe(origin);
    expect(parseRoomPath(roomUrl.pathname)).toBe(roomId);
    const written = new Y.Doc();
    Y.applyUpdate(written, seedUpdate(seed, personIdsInTurn()));
    for (const map of ['meta', 'participants', 'items', 'claims']) {
      expect(doc.getMap(map).toJSON()).toStrictEqual(written.getMap(map).toJSON());
    }
  });

  it('makes a new room id for each receipt, so a second room is created beside the first', async () => {
    const { docs, provisioner } = fakeProvisioner();

    const randomUUID = uuidsInTurn();

    const first = await createReceiptRoom(
      { provisioner, randomUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );
    const second = await createReceiptRoom(
      { provisioner, randomUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(first.isError).toBeUndefined();
    expect(second.isError).toBeUndefined();
    expect([...docs.keys()]).toStrictEqual(uuids.map((uuid) => `urn:split:room:${uuid}`));
    const [roomId] = [...docs.keys()];
    assert(roomId !== undefined, 'a room was created');
    await expect(provisioner.create(roomId)).rejects.toThrow(`Room ${roomId} already exists`);
  });

  it('creates a room converting nothing for a receipt whose display currency is its own currency', async () => {
    const { docs, provisioner } = fakeProvisioner();
    const own = receiptSeedSchema.parse({
      ...receiptSeedSchema.encode(seed),
      currency: 'JPY',
      displayCurrency: 'jpy',
      rate: 1,
    });

    const result = await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(own, personIdsInTurn()),
      route,
    );
    const [doc] = [...docs.values()];
    assert(doc !== undefined && docs.size === 1, 'one room was created');
    expect(result.isError).toBeUndefined();
    expect(doc.getMap('meta').toJSON()).toStrictEqual({
      title: 'Taverna',
      total: 2,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      tipsRecorded: { cardTipEur: false, cashTipEur: false },
      currency: 'JPY',
    });
  });

  it("answers with an error, and makes no room, when the server can't open Liveblocks", async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner({
      create: new ServerNotSetUpError('LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key.'),
    });

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "SplitSmart's server isn't set up to create rooms: LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key. No link was made. Tell the user, and don't retry.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('answers with a setup error, and makes no room, when Liveblocks refuses the secret key', async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner({
      create: new ServerNotSetUpError(
        'Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "403" with "Invalid secret key".',
      ),
    });

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'SplitSmart\'s server isn\'t set up to create rooms: Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "403" with "Invalid secret key". No link was made. Tell the user, and don\'t retry.',
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('answers with an error when Liveblocks refuses to create the room', async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner({ create: 'Service unavailable' });

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "The room could not be created: Service unavailable. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('adds no second full stop to a reason that already ends a sentence', async () => {
    errorLog();
    const { provisioner } = fakeProvisioner({
      create: 'Liveblocks answered "409" with "Room exists".',
    });

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'The room could not be created: Liveblocks answered "409" with "Room exists". No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can\'t create rooms right now.',
        },
      ],
    });
  });

  it('deletes the room, and answers with an error, when creating it times out after Liveblocks made it', async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner();
    const timingOut: RoomHost = {
      ...provisioner,
      create: (roomId: RoomId) =>
        provisioner
          .create(roomId)
          .then(() =>
            Promise.reject(
              new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
            ),
          ),
    };

    expect(
      await createReceiptRoom(
        { provisioner: timingOut, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "The room could not be created: The operation was aborted due to timeout. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('deletes the new room, and answers with an error, when the receipt cannot be written into it', async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner({ write: 'Request timed out' });

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
        route,
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "The receipt could not be written into a new room: Request timed out. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('names the room it leaves behind when the write and the delete both fail', async () => {
    errorLog();
    const { docs, provisioner } = fakeProvisioner({
      write: 'Request timed out',
      delete: 'Forbidden',
    });

    const result = await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );
    const [roomId] = [...docs.keys()];
    expect(result).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: `The receipt could not be written into a new room: Request timed out. The empty room "${roomId}" could not be deleted either: Forbidden. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.`,
        },
      ],
    });
  });

  it('logs nothing when it makes the room', async () => {
    const logged = errorLog();
    const { provisioner } = fakeProvisioner();

    await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(logged).toStrictEqual([]);
  });

  it('logs the error a write failed with, as one line, with what it wraps, the route and the room', async () => {
    const logged = errorLog();
    // As the room host rejects: a sentence for the tool's caller, over what the service answered.
    const failed = new Error('The data service failed', {
      cause: new Error('<html>502 from a proxy</html>'),
    });
    const { provisioner } = fakeProvisioner({ write: failed });

    const result = await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(result.content).toStrictEqual([
      {
        type: 'text',
        text: "The receipt could not be written into a new room: The data service failed. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.",
      },
    ]);
    expect(loggedLines(logged)).toMatchObject([
      {
        name: 'Error',
        message: 'The data service failed',
        causes: [{ name: 'Error', message: '<html>502 from a proxy</html>' }],
        ...route,
        details: { roomId: `urn:split:room:${aUUID()}` },
      },
    ]);
  });

  it("logs why the server isn't set up, with the route and the room it would have made", async () => {
    const logged = errorLog();
    const { provisioner } = fakeProvisioner({
      create: new ServerNotSetUpError("NEXT_PUBLIC_CONVEX_URL must be the data service's URL."),
    });

    await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(loggedLines(logged)).toMatchObject([
      {
        name: 'ServerNotSetUpError',
        message: "NEXT_PUBLIC_CONVEX_URL must be the data service's URL.",
        ...route,
        details: { roomId: `urn:split:room:${aUUID()}` },
      },
    ]);
  });

  it('logs the error creating the room failed with, when that is no fault of setup', async () => {
    const logged = errorLog();
    const { provisioner } = fakeProvisioner({ create: 'Service unavailable' });

    await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(loggedLines(logged)).toMatchObject([
      {
        message: 'Service unavailable',
        ...route,
        details: { roomId: `urn:split:room:${aUUID()}` },
      },
    ]);
  });

  it("logs both errors, the write's first, when the write and the delete both fail", async () => {
    const logged = errorLog();
    const { provisioner } = fakeProvisioner({ write: 'Request timed out', delete: 'Forbidden' });

    await createReceiptRoom(
      { provisioner, randomUUID: aUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
      route,
    );

    expect(loggedLines(logged)).toMatchObject([
      { message: 'Request timed out', details: { roomId: `urn:split:room:${aUUID()}` } },
      { message: 'Forbidden', details: { roomId: `urn:split:room:${aUUID()}` } },
    ]);
  });
});
