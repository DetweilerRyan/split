import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  MOST_ROOM_BYTES,
  ROOM_IS_TOO_LARGE,
  UPDATE_IS_INCOMPLETE,
  emptyRoomDoc,
  mergedRoomDoc,
} from './rooms';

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

/** The whole of `doc`, as the update a phone sends. */
function updateOf(doc: Y.Doc): ArrayBuffer {
  return bufferOf(Y.encodeStateAsUpdate(doc));
}

/** The people in a stored document, as a phone that fetches it reads them. */
function peopleIn(stored: ArrayBuffer): unknown {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(stored));
  return doc.getMap('people').toJSON();
}

/** What a merge left to keep, or a failure naming what it did instead. */
function kept(merge: ReturnType<typeof mergedRoomDoc>): ArrayBuffer {
  if (merge.kind !== 'merged') throw new Error(`Expected a merged document, not "${merge.kind}".`);
  return merge.doc;
}

describe("a room's document taking an update", () => {
  it('becomes the update, for a room with no document', () => {
    const merge = mergedRoomDoc(null, updateOf(docWith({ a: 'Ana' })));

    expect(peopleIn(kept(merge))).toEqual({ a: 'Ana' });
  });

  it('keeps what it held and adds what another phone sent', () => {
    const stored = kept(mergedRoomDoc(null, updateOf(docWith({ a: 'Ana' }))));

    const merge = mergedRoomDoc(stored, updateOf(docWith({ b: 'Bob' })));

    expect(peopleIn(kept(merge))).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('is unchanged by an update it holds already', () => {
    const update = updateOf(docWith({ a: 'Ana' }));
    const stored = kept(mergedRoomDoc(null, update));

    expect(mergedRoomDoc(stored, update)).toEqual({ kind: 'unchanged' });
  });

  it('is unchanged by an update that holds nothing, with or without a document', () => {
    const nothing = updateOf(new Y.Doc());
    const stored = kept(mergedRoomDoc(null, updateOf(docWith({ a: 'Ana' }))));

    expect(mergedRoomDoc(null, nothing)).toEqual({ kind: 'unchanged' });
    expect(mergedRoomDoc(stored, nothing)).toEqual({ kind: 'unchanged' });
  });

  it("refuses a phone's later edit without its earlier one, which it can't take whole", () => {
    const phone = docWith({ a: 'Ana' });
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').set('b', 'Bob');
    const laterEditAlone = bufferOf(Y.encodeStateAsUpdate(phone, before));

    expect(mergedRoomDoc(null, laterEditAlone)).toEqual({
      kind: 'refused',
      refusal: UPDATE_IS_INCOMPLETE,
    });
  });

  it('takes the later edit once it holds the earlier one', () => {
    const phone = docWith({ a: 'Ana' });
    const earlier = updateOf(phone);
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').set('b', 'Bob');
    const later = bufferOf(Y.encodeStateAsUpdate(phone, before));

    const merge = mergedRoomDoc(kept(mergedRoomDoc(null, earlier)), later);

    expect(peopleIn(kept(merge))).toEqual({ a: 'Ana', b: 'Bob' });
  });

  it('refuses an update that would take the room past its limit, and takes one just under it', () => {
    const tooLarge = updateOf(docWith({ big: 'x'.repeat(MOST_ROOM_BYTES) }));
    const justUnder = updateOf(docWith({ big: 'x'.repeat(MOST_ROOM_BYTES - 4096) }));

    expect(mergedRoomDoc(null, tooLarge)).toEqual({ kind: 'refused', refusal: ROOM_IS_TOO_LARGE });
    expect(kept(mergedRoomDoc(null, justUnder)).byteLength).toBeLessThanOrEqual(MOST_ROOM_BYTES);
  });

  it('measures the room, not the update, against its limit', () => {
    const half = Math.ceil(MOST_ROOM_BYTES / 2);
    const stored = kept(mergedRoomDoc(null, updateOf(docWith({ one: 'x'.repeat(half) }))));

    expect(mergedRoomDoc(stored, updateOf(docWith({ two: 'y'.repeat(half) })))).toEqual({
      kind: 'refused',
      refusal: ROOM_IS_TOO_LARGE,
    });
  });
});

describe('an empty room document', () => {
  it('holds nothing, and takes an update as a room with no document does', () => {
    const empty = emptyRoomDoc();

    expect(peopleIn(empty)).toEqual({});
    expect(peopleIn(kept(mergedRoomDoc(empty, updateOf(docWith({ a: 'Ana' })))))).toEqual({
      a: 'Ana',
    });
  });
});
