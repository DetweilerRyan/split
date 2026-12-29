/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { createRoomId } from '@/domain/room/roomId';

import { api } from './_generated/api';
import schema from './schema';

// The functions under test, found from this file, as Convex's convex-test guide shows.
const modules = import.meta.glob('./**/*.ts');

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

/**
 * A phone makes edits and sends what the server lacks of them, as far as it has heard; a phone
 * hears the server, taking its whole document; or an update sent before is sent again.
 */
type Step =
  | { readonly kind: 'write'; readonly phone: number; readonly edits: readonly Edit[] }
  | { readonly kind: 'hear'; readonly phone: number }
  | { readonly kind: 'again'; readonly nth: number };

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    arbitrary: fc.record({
      kind: fc.constant('write'),
      phone: fc.nat({ max: 2 }),
      edits: fc.array(edit, { minLength: 1, maxLength: 2 }),
    }),
    weight: 3,
  },
  { arbitrary: fc.record({ kind: fc.constant('hear'), phone: fc.nat({ max: 2 }) }), weight: 2 },
  { arbitrary: fc.record({ kind: fc.constant('again'), nth: fc.nat() }), weight: 1 },
);

/**
 * Makes `edits` to a phone's `doc`, and gives what the server lacks of it, going by `heard`: the
 * state vector of what the server held when the phone last heard it.
 */
function written(doc: Y.Doc, heard: Readonly<Uint8Array>, edits: readonly Edit[]): Uint8Array {
  const people = doc.getMap('people');
  for (const { key, name } of edits) {
    if (name === null) people.delete(key);
    else people.set(key, name);
  }
  return Y.encodeStateAsUpdate(doc, heard);
}

function peopleIn(doc: Y.Doc): unknown {
  return doc.getMap('people').toJSON();
}

describe("the server's copy of a room", () => {
  it('is the merge of everything phones sent, in whatever order and however often', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 12 }), async (steps) => {
        const server = convexTest(schema, modules);
        const roomId = createRoomId(() => crypto.randomUUID());
        const phones = [1, 2, 3].map((clientID) => {
          const doc = new Y.Doc();
          // Yjs picks an id at random, and the same input should make the same documents each run.
          doc.clientID = clientID;
          return doc;
        });
        // What the server held when each phone last heard it: nothing, to start with.
        const heard = phones.map(() => Y.encodeStateVector(new Y.Doc()));
        const sent: Uint8Array[] = [];
        // What plain Yjs makes of every update sent.
        const everything = new Y.Doc();

        for (const next of steps) {
          if (next.kind === 'hear') {
            const stored = await server.query(api.rooms.get, { roomId });
            if (stored === null) continue;
            Y.applyUpdate(phones[next.phone]!, new Uint8Array(stored));
            heard[next.phone] = Y.encodeStateVectorFromUpdate(new Uint8Array(stored));
            continue;
          }
          if (next.kind === 'write') {
            sent.push(written(phones[next.phone]!, heard[next.phone]!, next.edits));
          }
          const nth = next.kind === 'again' ? next.nth % Math.max(sent.length, 1) : sent.length - 1;
          const update = sent[nth];
          if (update === undefined) continue;
          Y.applyUpdate(everything, update);
          // An honest phone's update is never refused: it holds all the server lacks of its edits.
          await server.mutation(api.rooms.push, { roomId, update: update.slice().buffer });
        }

        const held = new Y.Doc();
        const stored = await server.query(api.rooms.get, { roomId });
        if (stored !== null) Y.applyUpdate(held, new Uint8Array(stored));
        expect(peopleIn(held)).toStrictEqual(peopleIn(everything));
      }),
    );
  });
});
