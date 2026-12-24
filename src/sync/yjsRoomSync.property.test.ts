import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { settled } from '@/utils/retainedCache.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import type { RoomServer, RoomVersion } from './convexRoomServer';
import { syncRoomDoc } from './yjsRoomSync';

/** What a request asks of the server. */
type Asked = 'missing' | 'take';

/** A value written to the receipt under `key`, or with null, whatever is under it deleted. */
type Edit = { readonly key: string; readonly value: number | null };

/** Few keys, so phones often write and delete the same one before either hears of the other. */
const edit: fc.Arbitrary<Edit> = fc.record({
  key: fc.constantFrom('title', 'tip', 'tax'),
  value: fc.oneof(
    { arbitrary: fc.nat({ max: 9 }), weight: 3 },
    { arbitrary: fc.constant(null), weight: 1 },
  ),
});

/** Which phone a step is for, counted round however many phones the room has. */
const phone = fc.nat({ max: 2 });

/**
 * When a phone's step happens: now, with null, or that many promise callbacks after the server
 * next answers the phone, which is about when its run of requests ends.
 */
const gap = fc.oneof(
  { arbitrary: fc.constant(null), weight: 2 },
  { arbitrary: fc.nat({ max: 5 }), weight: 1 },
);

/** What happens next in a room: to a phone, to the server, or to the time. */
const act = fc.oneof(
  { arbitrary: fc.record({ kind: fc.constant('edit'), phone, gap, edit }), weight: 5 },
  // The server tells the phone its version as it is now, unless the phone has heard it.
  { arbitrary: fc.record({ kind: fc.constant('news'), phone, gap }), weight: 4 },
  // The server refuses the next requests of one kind, as when it can't be reached.
  {
    arbitrary: fc.record({
      kind: fc.constant('refuse'),
      asked: fc.constantFrom<Asked>('missing', 'take'),
      times: fc.integer({ min: 1, max: 3 }),
    }),
    weight: 2,
  },
  // Time passes: short of a first retry's wait, just enough for it, and enough for any.
  {
    arbitrary: fc.record({
      kind: fc.constant('advance'),
      ms: fc.constantFrom(999, 1_000, 2_000, 30_000),
    }),
    weight: 2,
  },
);

type Act = typeof act extends fc.Arbitrary<infer Each> ? Each : never;

/**
 * A step of a room's story: something happens, or the test waits. Steps with no wait between
 * them happen in one go, and the waits are short, so an edit or the server's news often lands
 * while a request is on its way.
 */
const step = fc.oneof(
  { arbitrary: act, weight: 13 },
  // A few of the promise callbacks queued run, and no more.
  {
    arbitrary: fc.record({ kind: fc.constant('wait'), microtasks: fc.nat({ max: 8 }) }),
    weight: 5,
  },
  // Every promise callback queued runs.
  { arbitrary: fc.record({ kind: fc.constant('settle') }), weight: 2 },
);

type Step = typeof step extends fc.Arbitrary<infer Each> ? Each : never;

/**
 * A room as it starts: what each of its two or three phones had saved before it synced, and how
 * many promise callbacks the server takes to answer each request, in turn and round again.
 */
const start = fc.record({
  saved: fc.array(fc.array(edit, { maxLength: 2 }), { minLength: 2, maxLength: 3 }),
  lags: fc.array(fc.nat({ max: 4 }), { minLength: 1, maxLength: 5 }),
});

async function wait(microtasks: number): Promise<void> {
  for (let waited = 0; waited < microtasks; waited += 1) await Promise.resolve();
}

/** What `doc` holds of the receipt, as plain values. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which has no readonly form.
function read(doc: Y.Doc): unknown {
  return doc.getMap('receipt').toJSON();
}

/** Makes `change` to the receipt in `doc`, as an edit made on that document. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which this writes to.
function make(doc: Y.Doc, { key, value }: Edit): void {
  const receipt = doc.getMap('receipt');
  if (value === null) receipt.delete(key);
  else receipt.set(key, value);
}

/**
 * The server's copy of a room, in a real Yjs document, kept as convex/rooms.ts keeps it: `take`
 * merges an update, `missing` gives what a state vector lacks of the copy, and each change to the
 * copy counts once in `rev`. An update that changes nothing counts as none. It answers each
 * request after the next of `lags` promise callbacks. A phone hears the server's version only
 * when the test tells it.
 */
function fakeServer(lags: readonly number[]) {
  const copy = new Y.Doc();
  let rev = 0;
  let requests = 0;
  const refusing = new Map<Asked, number>();
  copy.on('update', () => {
    rev += 1;
  });

  /** One phone's connection to the server. */
  function connect() {
    const watching = new Set<(version: RoomVersion) => void>();
    /** What to begin as the server next answers this phone. */
    const onAnswer: (() => void)[] = [];
    let heard: number | null = null;

    /** One request, answered after its lag, or refused while the server refuses its kind. */
    async function answer<Answer>(kind: Asked, give: () => Answer): Promise<Answer> {
      const lag = lags[requests % lags.length] ?? 0;
      requests += 1;
      await wait(lag + 1);
      for (const begin of onAnswer.splice(0)) begin();
      const left = refusing.get(kind) ?? 0;
      if (left > 0) {
        refusing.set(kind, left - 1);
        throw new Error(`The server refused to answer "${kind}".`);
      }
      return give();
    }

    const server: RoomServer = {
      watchVersion(onVersion) {
        watching.add(onVersion);
        return () => watching.delete(onVersion);
      },
      missing: (vector) => answer('missing', () => Y.encodeStateAsUpdate(copy, vector.slice())),
      take: (update) => answer('take', () => Y.applyUpdate(copy, update.slice())),
    };

    return {
      server,
      /** Whether the phone has heard any version of the server's. */
      hasHeard: () => heard !== null,
      /** Tells the phone the server's version now, unless it has heard it. Gives whether it told. */
      tell(): boolean {
        if (heard === rev) return false;
        heard = rev;
        const version = { rev, vector: Y.encodeStateVector(copy) };
        for (const onVersion of watching) onVersion(version);
        return true;
      },
      /** Does `then` once, `microtasks` promise callbacks after the server next answers the phone. */
      afterAnswer(microtasks: number, then: () => void) {
        onAnswer.push(() => void wait(microtasks).then(then));
      },
    };
  }

  return {
    connect,
    copy,
    /** Refuses the next `times` requests of `kind`, on top of those it refuses already. */
    refuse(kind: Asked, times: number) {
      refusing.set(kind, (refusing.get(kind) ?? 0) + times);
    },
    /** Answers every request from now on. */
    works() {
      refusing.clear();
    },
  };
}

/**
 * A room of phones that sync through one server, each on its own clock. `everything` merges every
 * phone's document as it was after each edit made on it, with no server between them.
 */
function roomOf(saved: readonly (readonly Edit[])[], lags: readonly number[]) {
  const room = fakeServer(lags);
  const everything = new Y.Doc();

  /** Makes `change` on `doc`, as its phone's person would. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which this writes to.
  function edited(doc: Y.Doc, change: Edit): void {
    make(doc, change);
    Y.applyUpdate(everything, Y.encodeStateAsUpdate(doc));
  }

  const phones = saved.map((edits, nth) => {
    const doc = new Y.Doc();
    // Yjs picks an id at random, and the same input should make the same documents each run.
    doc.clientID = nth + 1;
    for (const change of edits) edited(doc, change);
    const link = room.connect();
    const scheduler = fakeScheduler();
    const sync = syncRoomDoc(doc, { server: link.server, scheduler, onError: () => undefined });
    return { doc, sync, scheduler, link };
  });

  /** The phone a step names, counted round the room's. */
  function phoneAt(nth: number) {
    const found = phones[nth % phones.length];
    if (found === undefined) throw new Error('The room has no phones.');
    return found;
  }

  /** Does `then` now, or with a `gap`, that long after the server next answers the phone. */
  function at(nth: number, gap: number | null, then: () => void): void {
    if (gap === null) then();
    else phoneAt(nth).link.afterAnswer(gap, then);
  }

  function does(next: Act): void {
    switch (next.kind) {
      case 'edit':
        at(next.phone, next.gap, () => edited(phoneAt(next.phone).doc, next.edit));
        break;
      case 'news':
        at(next.phone, next.gap, () => void phoneAt(next.phone).link.tell());
        break;
      case 'refuse':
        room.refuse(next.asked, next.times);
        break;
      case 'advance':
        for (const { scheduler } of phones) scheduler.advance(next.ms);
        break;
    }
  }

  /** Waits until every request is answered, and each phone has heard of each change. */
  async function quiet(): Promise<void> {
    await settled();
    while (phones.filter(({ link }) => link.tell()).length > 0) await settled();
  }

  return {
    copy: room.copy,
    everything,
    phones,
    /**
     * Does each of `steps`, in turn. It calls `atRest` each time every promise callback queued
     * has run, so no request is on its way.
     */
    async play(steps: readonly Step[], atRest: () => void = () => undefined): Promise<void> {
      for (const next of steps) {
        if (next.kind === 'wait') await wait(next.microtasks);
        else if (next.kind === 'settle') {
          await settled();
          atRest();
        } else does(next);
      }
    },
    /**
     * Lets the room come to rest: the server answers again, each phone hears of each change, and
     * the longest wait for a retry passes.
     */
    async rest(): Promise<void> {
      room.works();
      await quiet();
      for (const { scheduler } of phones) scheduler.advance(30_000);
      await quiet();
    },
  };
}

describe('syncRoomDoc', () => {
  it("brings every phone's document and the server's to hold every edit made, once the server answers again and each phone has sent all it has, however edits, refusals and the server's news fell", async () => {
    await fc.assert(
      fc.asyncProperty(
        start,
        fc.array(step, { maxLength: 40, size: 'medium' }),
        async ({ saved, lags }, steps) => {
          const room = roomOf(saved, lags);
          await room.play(steps);

          await room.rest();

          for (const { doc, sync, scheduler } of room.phones) {
            const idle = vi.fn<() => void>();
            sync.whenIdle(idle);
            expect(idle).toHaveBeenCalledOnce();
            expect(scheduler.pending()).toBe(0);
            expect(read(doc)).toStrictEqual(read(room.copy));
          }
          expect(read(room.copy)).toStrictEqual(read(room.everything));
        },
      ),
    );
  });

  it("is idle whenever no request is on its way, no retry waits and the phone has heard the server's version", async () => {
    await fc.assert(
      fc.asyncProperty(
        start,
        fc.array(step, { maxLength: 40, size: 'medium' }),
        async ({ saved, lags }, steps) => {
          const room = roomOf(saved, lags);

          await room.play(steps, () => {
            for (const { sync, scheduler, link } of room.phones) {
              const idle = vi.fn<() => void>();
              sync.whenIdle(idle)();
              if (link.hasHeard() && scheduler.pending() === 0) expect(idle).toHaveBeenCalledOnce();
            }
          });
        },
      ),
    );
  });
});
