// @vitest-environment edge-runtime
import { makeFunctionReference } from 'convex/server';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { createRoomId } from '@/domain/room/roomId';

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

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** A name set under `key` of a document's `people` map, or with null, whatever is under it deleted. */
type Edit = { readonly key: string; readonly name: string | null };

/** Few keys, so phones often write and delete the same one without hearing each other. */
const edit: fc.Arbitrary<Edit> = fc.record({
  key: fc.constantFrom('a', 'b', 'c'),
  name: fc.oneof(
    { arbitrary: fc.constantFrom('Ana', 'Bob', 'Cy'), weight: 3 },
    { arbitrary: fc.constant(null), weight: 1 },
  ),
});

/** Which phone a step is for, counted round however many phones there are. */
const phone = fc.nat({ max: 3 });

/** What a phone does next, or what the server is sent next. */
type Step =
  | {
      readonly kind: 'write';
      readonly phone: number;
      readonly edits: readonly Edit[];
      readonly sends: boolean;
    }
  | { readonly kind: 'share'; readonly from: number; readonly to: number }
  | { readonly kind: 'again'; readonly nth: number };

const step: fc.Arbitrary<Step> = fc.oneof(
  // The phone makes edits, which it keeps, and then sends its whole document or doesn't yet. With
  // no edits, it sends what the server may hold already.
  {
    arbitrary: fc.record({
      kind: fc.constant('write'),
      phone,
      edits: fc.array(edit, { maxLength: 2 }),
      sends: fc.nat({ max: 3 }).map((n) => n > 0),
    }),
    weight: 6,
  },
  // One phone takes all another holds, sent or not, so its next update carries the other's edits.
  { arbitrary: fc.record({ kind: fc.constant('share'), from: phone, to: phone }), weight: 1 },
  // The nth update sent so far is sent again: at once, or after later ones.
  { arbitrary: fc.record({ kind: fc.constant('again'), nth: fc.nat() }), weight: 3 },
);

/** How many phones write to a room, and what they do, in turn. */
const story = fc.record({
  phones: fc.integer({ min: 2, max: 4 }),
  steps: fc.array(step, { maxLength: 12, size: 'medium' }),
});

function peopleIn(doc: Y.Doc): unknown {
  return doc.getMap('people').toJSON();
}

/**
 * A room on a backend of its own, after `phones` phones did `steps`. Each phone is another
 * browser, with its own pass. `everything` merges every update sent, as plain Yjs does.
 */
async function roomAfter({
  phones,
  steps,
}: {
  readonly phones: number;
  readonly steps: readonly Step[];
}) {
  const backend = testBackend();
  const roomId = newRoomId();
  const everything = new Y.Doc();
  const sent: Uint8Array[] = [];
  /** The server's `rev` before and after each update sent again. */
  const again: { readonly before: number; readonly after: number }[] = [];
  const docs = Array.from({ length: phones }, (_, nth) => {
    const doc = new Y.Doc();
    // Yjs picks an id at random, and the same input should make the same documents each run.
    doc.clientID = nth + 1;
    return { doc, server: backend.as(roomId) };
  });
  const reader = backend.as(roomId);

  function at(nth: number) {
    const found = docs[nth % docs.length];
    if (found === undefined) throw new Error('The room has no phones.');
    return found;
  }

  async function rev(): Promise<number> {
    return (await reader.query(version, { roomId })).rev;
  }

  /** Sends `update` as the phone `nth` names. */
  async function send(nth: number, update: Readonly<Uint8Array>): Promise<void> {
    await at(nth).server.mutation(take, { roomId, update: bufferOf(update) });
  }

  async function does(next: Step): Promise<void> {
    switch (next.kind) {
      case 'write': {
        const { doc } = at(next.phone);
        for (const { key, name } of next.edits) {
          if (name === null) doc.getMap('people').delete(key);
          else doc.getMap('people').set(key, name);
        }
        if (!next.sends) break;
        const update = Y.encodeStateAsUpdate(doc);
        sent.push(update);
        Y.applyUpdate(everything, update);
        await send(next.phone, update);
        break;
      }
      case 'share':
        Y.applyUpdate(at(next.to).doc, Y.encodeStateAsUpdate(at(next.from).doc));
        break;
      case 'again': {
        const update = sent[next.nth % Math.max(sent.length, 1)];
        if (update === undefined) break;
        const before = await rev();
        await send(next.nth, update);
        again.push({ before, after: await rev() });
        break;
      }
    }
  }

  for (const next of steps) await does(next);

  return {
    everything,
    sent,
    again,
    version: async () => reader.query(version, { roomId }),
    /** What the server sends a phone that holds `mine`, as an update. */
    async missingFrom(mine: Y.Doc): Promise<Uint8Array> {
      const vector = bufferOf(Y.encodeStateVector(mine));
      return new Uint8Array(await reader.query(missing, { roomId, vector }));
    },
  };
}

describe("the server's copy of a room, whatever phones send it, in whatever order, however often", () => {
  it('gives a phone what it lacks of everything sent, whichever of the updates the phone holds', async () => {
    await fc.assert(
      fc.asyncProperty(
        story,
        // Whether the phone holds each update sent, in turn and round again.
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        async (told, holds) => {
          const room = await roomAfter(told);
          const mine = new Y.Doc();
          for (const update of room.sent.filter((_, nth) => holds[nth % holds.length] === true)) {
            Y.applyUpdate(mine, update);
          }

          Y.applyUpdate(mine, await room.missingFrom(mine));

          expect(peopleIn(mine)).toStrictEqual(peopleIn(room.everything));
        },
      ),
    );
  });

  it('counts no change for an update it was sent before', async () => {
    await fc.assert(
      fc.asyncProperty(story, async (told) => {
        const room = await roomAfter(told);

        expect(room.again.map(({ after }) => after)).toStrictEqual(
          room.again.map(({ before }) => before),
        );
      }),
    );
  });

  it('gives the state vector of everything sent', async () => {
    await fc.assert(
      fc.asyncProperty(story, async (told) => {
        const room = await roomAfter(told);

        const { vector } = await room.version();

        expect(Y.decodeStateVector(new Uint8Array(vector))).toStrictEqual(
          Y.decodeStateVector(Y.encodeStateVector(room.everything)),
        );
      }),
    );
  });
});
