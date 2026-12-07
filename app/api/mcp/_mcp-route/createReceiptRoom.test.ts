import { assert, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import type { RoomId } from '@/domain/room/roomId';
import { parseRoomPath } from '@/domain/room/roomPath';
import { hydrateFromSeed } from '@/sync/seedCodec';
import { createReceiptRoom, receiptRoomOutputSchema } from './createReceiptRoom';
import { SecretKeyRefusedError, type RoomProvisioner } from '../../_liveblocks/liveblocks';

const origin = 'https://split.example';
const seed: ReceiptSeed = receiptSeedSchema.parse({
  title: 'Taverna',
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
  const provisioner: RoomProvisioner = {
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
  };
  return { docs, openProvisioner: () => provisioner };
}

describe('creating a receipt room', () => {
  it('creates a room holding the receipt, and answers with its link as text and as structured content', async () => {
    const { docs, openProvisioner } = fakeProvisioner();

    const result = await createReceiptRoom(openProvisioner, origin, seed);
    const [room] = [...docs];
    assert(room !== undefined && docs.size === 1, 'one room was created');
    const [roomId, doc] = room;
    const roomUrl = new URL(receiptRoomOutputSchema.parse(result.structuredContent).roomUrl);
    expect(result).toStrictEqual({
      content: [
        { type: 'text', text: `Receipt room link (anyone with it can open it): ${roomUrl.href}` },
      ],
      structuredContent: { roomUrl: roomUrl.href },
    });
    expect(roomUrl.origin).toBe(origin);
    expect(parseRoomPath(roomUrl.pathname)).toBe(roomId);
    const hydrated = new Y.Doc();
    hydrateFromSeed(hydrated, seed);
    for (const map of ['meta', 'participants', 'items', 'claims']) {
      expect(doc.getMap(map).toJSON()).toStrictEqual(hydrated.getMap(map).toJSON());
    }
  });

  it('refuses a receipt with no items, and makes no room', async () => {
    const { docs, openProvisioner } = fakeProvisioner();

    expect(await createReceiptRoom(openProvisioner, origin, { ...seed, items: [] })).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "Invalid receipt: items: must have at least one entry, since a room needs an item to split. No link was made. Add the receipt's items and call the tool again.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it("answers with an error, and makes no room, when the server can't open Liveblocks", async () => {
    const result = await createReceiptRoom(
      () => {
        throw new Error('LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key.');
      },
      origin,
      seed,
    );
    expect(result).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "SplitSmart's server isn't set up to create rooms: LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key. No link was made. Tell the user, and don't retry.",
        },
      ],
    });
  });

  it('answers with a setup error, and makes no room, when Liveblocks refuses the secret key', async () => {
    const { docs, openProvisioner } = fakeProvisioner({
      create: new SecretKeyRefusedError(
        'Liveblocks refused LIVEBLOCKS_SECRET_KEY (403: Invalid secret key).',
      ),
    });

    expect(await createReceiptRoom(openProvisioner, origin, seed)).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "SplitSmart's server isn't set up to create rooms: Liveblocks refused LIVEBLOCKS_SECRET_KEY (403: Invalid secret key). No link was made. Tell the user, and don't retry.",
        },
      ],
    });
    expect(docs.size).toBe(0);
  });

  it('answers with an error when Liveblocks refuses to create the room', async () => {
    const { docs, openProvisioner } = fakeProvisioner({ create: 'Service unavailable' });

    expect(await createReceiptRoom(openProvisioner, origin, seed)).toStrictEqual({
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

  it('deletes the room, and answers with an error, when creating it times out after Liveblocks made it', async () => {
    const fake = fakeProvisioner();
    const provisioner = fake.openProvisioner();
    function timingOut(): RoomProvisioner {
      return {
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
    }

    expect(await createReceiptRoom(timingOut, origin, seed)).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "The room could not be created: The operation was aborted due to timeout. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.",
        },
      ],
    });
    expect(fake.docs.size).toBe(0);
  });

  it('deletes the new room, and answers with an error, when the receipt cannot be written into it', async () => {
    const { docs, openProvisioner } = fakeProvisioner({ write: 'Request timed out' });

    expect(await createReceiptRoom(openProvisioner, origin, seed)).toStrictEqual({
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
    const { docs, openProvisioner } = fakeProvisioner({
      write: 'Request timed out',
      delete: 'Forbidden',
    });

    const result = await createReceiptRoom(openProvisioner, origin, seed);
    const [roomId] = [...docs.keys()];
    expect(result).toStrictEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: `The receipt could not be written into a new room: Request timed out. The empty room ${roomId} could not be deleted either: Forbidden. No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.`,
        },
      ],
    });
  });
});
