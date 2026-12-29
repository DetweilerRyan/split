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

/** The edits `phone` made since `before`, without what came earlier. */
function editsSince(phone: Y.Doc, before: Readonly<Uint8Array>): ArrayBuffer {
  return bufferOf(Y.encodeStateAsUpdate(phone, before));
}

/** The whole of a document that, stored, takes exactly `bytes` bytes. */
function updateOfSize(bytes: number): ArrayBuffer {
  let length = bytes - 64;
  for (let tries = 0; tries < 8; tries += 1) {
    const update = updateOf(docWith({ big: 'x'.repeat(length) }));
    if (update.byteLength === bytes) return update;
    length += bytes - update.byteLength;
  }
  throw new Error(`No document of exactly ${bytes} bytes was found.`);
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

  it('refuses an update only part of which it can take, and keeps none of it', () => {
    const ana = docWith({ a: 'Ana' });
    const bob = docWith({ b: 'Bob' });
    const before = Y.encodeStateVector(bob);
    bob.getMap('people').set('c', 'Cy');
    const wholeAndOrphan = bufferOf(
      Y.mergeUpdates([Y.encodeStateAsUpdate(ana), Y.encodeStateAsUpdate(bob, before)]),
    );

    expect(mergedRoomDoc(null, wholeAndOrphan)).toEqual({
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

  it('takes a room of exactly its limit, and refuses one a byte over', () => {
    const atLimit = mergedRoomDoc(null, updateOfSize(MOST_ROOM_BYTES));

    expect(kept(atLimit).byteLength).toBe(MOST_ROOM_BYTES);
    expect(mergedRoomDoc(null, updateOfSize(MOST_ROOM_BYTES + 1))).toEqual({
      kind: 'refused',
      refusal: ROOM_IS_TOO_LARGE,
    });
  });

  it('refuses the update that takes a room past its limit, though neither is over it alone', () => {
    const half = Math.ceil(MOST_ROOM_BYTES / 2);
    const stored = kept(mergedRoomDoc(null, updateOf(docWith({ one: 'x'.repeat(half) }))));

    expect(mergedRoomDoc(stored, updateOf(docWith({ two: 'y'.repeat(half) })))).toEqual({
      kind: 'refused',
      refusal: ROOM_IS_TOO_LARGE,
    });
  });

  it('takes a phone’s whole copy of a room over half its limit, with one edit more', () => {
    const phone = docWith({ big: 'x'.repeat(Math.ceil(MOST_ROOM_BYTES * 0.6)) });
    const stored = kept(mergedRoomDoc(null, updateOf(phone)));

    const merge = mergedRoomDoc(stored, updateOf(docWith({ b: 'Bob' }, phone)));

    expect(peopleIn(kept(merge))).toMatchObject({ b: 'Bob' });
  });
});

describe("a room's document taking a deletion", () => {
  it('takes a deletion of what it holds, and holds it no more', () => {
    const phone = docWith({ a: 'Ana', b: 'Bob' });
    const stored = kept(mergedRoomDoc(null, updateOf(phone)));
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').delete('a');

    const merge = mergedRoomDoc(stored, editsSince(phone, before));

    expect(peopleIn(kept(merge))).toEqual({ b: 'Bob' });
  });

  it('is unchanged by a deletion it has taken already', () => {
    const phone = docWith({ a: 'Ana' });
    const stored = kept(mergedRoomDoc(null, updateOf(phone)));
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').delete('a');
    const deletion = editsSince(phone, before);

    const afterOnce = kept(mergedRoomDoc(stored, deletion));

    expect(mergedRoomDoc(afterOnce, deletion)).toEqual({ kind: 'unchanged' });
  });

  it("refuses a deletion of what it doesn't hold", () => {
    const phone = docWith({ a: 'Ana' });
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').delete('a');

    expect(mergedRoomDoc(null, editsSince(phone, before))).toEqual({
      kind: 'refused',
      refusal: UPDATE_IS_INCOMPLETE,
    });
  });

  it('drops what a deleted value held', () => {
    const phone = docWith({ big: 'x'.repeat(10_000) });
    const stored = kept(mergedRoomDoc(null, updateOf(phone)));
    const before = Y.encodeStateVector(phone);
    phone.getMap('people').delete('big');

    const merge = mergedRoomDoc(stored, editsSince(phone, before));

    expect(kept(merge).byteLength).toBeLessThan(1000);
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
