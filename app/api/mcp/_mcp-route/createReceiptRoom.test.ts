import { assert, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import type { RoomId } from '@/domain/room/roomId';
import { parseRoomPath } from '@/domain/room/roomPath';
import { personIdsInTurn } from '@/sync/receiptStore.testing';
import { seedUpdate } from '@/sync/seedCodec';

import {
  type RoomHost,
  createReceiptRoom,
  receiptRoomOutputSchema,
  receiptRoomToolDescription,
} from './createReceiptRoom';

const origin = 'https://split.example';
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

/** The error a host rejects with when the server isn't set up to reach it. */
class NotSetUpError extends Error {
  override readonly name = 'NotSetUpError';
}

/**
 * A room host in memory, keeping the contract the tool relies on: it makes a room holding the
 * update in one step, and refuses to make one that exists. `refusal` makes every call reject with
 * that error, or with an error of that message.
 */
function fakeProvisioner(refusal?: string | Error) {
  const docs = new Map<RoomId, Y.Doc>();
  const provisioner: RoomHost = {
    create: (roomId, update) => {
      if (refusal !== undefined) {
        return Promise.reject(typeof refusal === 'string' ? new Error(refusal) : refusal);
      }
      if (docs.has(roomId)) return Promise.reject(new Error(`Room ${roomId} already exists`));
      const doc = new Y.Doc();
      Y.applyUpdate(doc, update.slice());
      docs.set(roomId, doc);
      return Promise.resolve();
    },
    isNotSetUp: (error) => error instanceof NotSetUpError,
  };
  return { docs, provisioner };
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
    );
    const second = await createReceiptRoom(
      { provisioner, randomUUID },
      origin,
      seedUpdate(seed, personIdsInTurn()),
    );

    expect(first.isError).toBeUndefined();
    expect(second.isError).toBeUndefined();
    expect([...docs.keys()]).toStrictEqual(uuids.map((uuid) => `urn:split:room:${uuid}`));
    const [roomId] = [...docs.keys()];
    assert(roomId !== undefined, 'a room was created');
    await expect(provisioner.create(roomId, seedUpdate(seed, personIdsInTurn()))).rejects.toThrow(
      `Room ${roomId} already exists`,
    );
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

  it("answers with an error, and makes no room, when the server isn't set up to reach the rooms' server", async () => {
    const { docs, provisioner } = fakeProvisioner(
      new NotSetUpError(
        'Some environment variables are malformed:\n- ROOM_PASS_PRIVATE_KEY must be the private key `node scripts/room-pass-keys.ts` prints.',
      ),
    );

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "SplitSmart's server isn't set up to create rooms: Some environment variables are malformed:\n- ROOM_PASS_PRIVATE_KEY must be the private key `node scripts/room-pass-keys.ts` prints. No link was made. Tell the user, and don't retry.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it("answers with a setup error, and makes no room, when the rooms' server refuses the server's pass", async () => {
    const { docs, provisioner } = fakeProvisioner(
      new NotSetUpError(
        'Convex refused the pass this server signed: Convex answered "401" with "Could not verify OIDC token claim".',
      ),
    );

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'SplitSmart\'s server isn\'t set up to create rooms: Convex refused the pass this server signed: Convex answered "401" with "Could not verify OIDC token claim". No link was made. Tell the user, and don\'t retry.',
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it("answers with an error it can retry, and makes no room, when the rooms' server refuses to create the room", async () => {
    const { docs, provisioner } = fakeProvisioner('Service unavailable');

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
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
    const { provisioner } = fakeProvisioner('Convex answered "200" with "Room exists".');

    expect(
      await createReceiptRoom(
        { provisioner, randomUUID: aUUID },
        origin,
        seedUpdate(seed, personIdsInTurn()),
      ),
    ).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'The room could not be created: Convex answered "200" with "Room exists". No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can\'t create rooms right now.',
        },
      ],
    });
  });

  it('answers with an error and no link when creating the room times out, though the room was made', async () => {
    const { docs, provisioner } = fakeProvisioner();
    const timingOut: RoomHost = {
      ...provisioner,
      create: (roomId, update) =>
        provisioner
          .create(roomId, update)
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
    // The room stays, under a name nobody was given: one step leaves nothing half-made to delete.
    expect(docs.size).toBe(1);
  });

  it('asks the host once for each receipt, with the receipt whole, and never again when refused', async () => {
    const { provisioner } = fakeProvisioner('Service unavailable');
    const create = vi.fn(provisioner.create);
    const update = seedUpdate(seed, personIdsInTurn());

    await createReceiptRoom(
      { provisioner: { ...provisioner, create }, randomUUID: aUUID },
      origin,
      update,
    );

    expect(create.mock.calls).toStrictEqual([[`urn:split:room:${aUUID()}`, update]]);
  });
});
