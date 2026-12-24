import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { settled } from '@/utils/retainedCache.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import type { RoomServer, RoomVersion } from './convexRoomServer';
import { isEmptyDoc, syncRoomDoc } from './yjsRoomSync';

/** What a request asks of the server. */
type Asked = 'missing' | 'take';

/**
 * The server's copy of a room, in a real Yjs document, kept as convex/rooms.ts keeps it: `take`
 * merges an update, and each change to the copy counts once in `rev`. An update that changes
 * nothing counts as none. Requests are answered at once unless held. A phone hears the server's
 * version only when `quiet` tells it, as a message from the server comes: in a task of its own,
 * never while a request's answer is being handled.
 */
function fakeServer({ reached = true } = {}) {
  const copy = new Y.Doc();
  let rev = 0;
  let isReached = reached;
  let gate: Promise<void> = Promise.resolve();
  const failing = new Map<Asked, Error>();
  const asked: Asked[] = [];
  const taken: Uint8Array[] = [];
  const lacked: { readonly vector: Uint8Array; readonly sent: Uint8Array }[] = [];
  /** Each phone watching the version, and the `rev` it last heard, or null before it hears any. */
  const watching = new Map<(version: RoomVersion) => void, number | null>();
  const watchErrors = new Set<(error: unknown) => void>();

  function version(): RoomVersion {
    return { rev, vector: Y.encodeStateVector(copy) };
  }
  copy.on('update', () => {
    rev += 1;
  });

  /** Tells each phone that hasn't heard it the server's version now. Gives whether it told any. */
  function tell(): boolean {
    if (!isReached) return false;
    let told = false;
    for (const [onVersion, heard] of watching) {
      if (heard === rev) continue;
      watching.set(onVersion, rev);
      onVersion(version());
      told = true;
    }
    return told;
  }

  /** One request, answered once nothing holds it, or refused while the server fails its kind. */
  async function answer<Answer>(kind: Asked, give: () => Answer): Promise<Answer> {
    asked.push(kind);
    await gate;
    const failure = failing.get(kind);
    if (failure !== undefined) throw failure;
    return give();
  }

  const server: RoomServer = {
    watchVersion(onVersion, onError) {
      watching.set(onVersion, null);
      watchErrors.add(onError);
      return () => {
        watching.delete(onVersion);
        watchErrors.delete(onError);
      };
    },
    missing: (vector) =>
      answer('missing', () => {
        const sent = Y.encodeStateAsUpdate(copy, vector.slice());
        lacked.push({ vector: vector.slice(), sent });
        return sent;
      }),
    take: (update) =>
      answer('take', () => {
        taken.push(update.slice());
        Y.applyUpdate(copy, update.slice());
      }),
  };

  return {
    server,
    /** The server's copy. A test writes to it as another phone's edit, already merged, would. */
    copy,
    /** Each request the server was sent, in turn. */
    asked,
    /** Each update the server was asked to take, in turn. */
    taken,
    /** Each state vector the server was asked what's missing from, and what it sent, in turn. */
    lacked,
    version,
    /** How many phones watch the server's version. */
    watching: () => watching.size,
    /**
     * Waits until every request that isn't held is answered, and each phone has heard of each
     * change and done all it does about it.
     */
    async quiet() {
      await settled();
      while (tell()) await settled();
    },
    /** Lets the phones hear the server's version from now on, as once its first answer comes. */
    reach() {
      isReached = true;
    },
    /** Leaves every request from now on unanswered until the function it returns is called. */
    hold() {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      gate = promise.then(() => undefined);
      return () => resolve(undefined);
    },
    /** Refuses each request with `error` from now on, or only those of one `kind`. */
    fails(error: Error, kind?: Asked) {
      for (const each of kind === undefined ? (['missing', 'take'] as const) : [kind]) {
        failing.set(each, error);
      }
    },
    /** Answers every request again. */
    works() {
      failing.clear();
    },
    /** Fails each phone's watch of the version with `error`. */
    failWatching(error: Error) {
      for (const onError of watchErrors) onError(error);
    },
  };
}

/** What `doc` holds of the receipt, as plain values. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which has no readonly form.
function read(doc: Y.Doc): unknown {
  return doc.getMap('receipt').toJSON();
}

/** Writes `value` to the receipt in `doc` under `key`, as an edit made on that document. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which this writes to.
function write(doc: Y.Doc, key: string, value: string | number): void {
  doc.getMap('receipt').set(key, value);
}

/** A phone whose document syncs with `server`, on a clock the test moves by hand. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which the sync writes to.
function phone({ server }: { readonly server: RoomServer }, doc: Y.Doc = new Y.Doc()) {
  const scheduler = fakeScheduler();
  const onError = vi.fn<(error: unknown) => void>();
  const sync = syncRoomDoc(doc, { server, scheduler, onError });
  return { doc, sync, scheduler, onError };
}

describe('isEmptyDoc', () => {
  it('is empty for a document nothing was written to', () => {
    expect(isEmptyDoc(new Y.Doc())).toBe(true);
  });

  it('is not empty once something is written, even after it is deleted again', () => {
    const doc = new Y.Doc();
    write(doc, 'title', 'Dinner');
    expect(isEmptyDoc(doc)).toBe(false);

    doc.getMap('receipt').delete('title');
    expect(read(doc)).toStrictEqual({});
    expect(isEmptyDoc(doc)).toBe(false);
  });

  it('is not empty once it holds what another document wrote', () => {
    const other = new Y.Doc();
    write(other, 'title', 'Dinner');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));

    expect(isEmptyDoc(doc)).toBe(false);
  });
});

describe('news that arrives just as a run of requests ends', () => {
  // The run ends a few microtasks after the server's last answer, and news in that gap once found
  // nobody listening. How many depends on the engine, so each test tries every gap near it.
  const gaps = Array.from({ length: 10 }, (_, gap) => gap);

  /** A server that, `gap` microtasks after it first answers `missing`, does `then`. */
  function serverThat(gap: number, then: (tell: () => void) => void) {
    const copy = new Y.Doc();
    const state = { rev: 0, asked: false, tell: (_version: RoomVersion): void => undefined };
    function tell() {
      state.tell({ rev: state.rev, vector: Y.encodeStateVector(copy) });
    }
    async function after(microtasks: number): Promise<void> {
      for (let waited = 0; waited < microtasks; waited += 1) await Promise.resolve();
    }
    const server: RoomServer = {
      watchVersion(onVersion) {
        state.tell = onVersion;
        return () => undefined;
      },
      missing: async (vector) => {
        const update = Y.encodeStateAsUpdate(copy, vector);
        if (!state.asked) {
          state.asked = true;
          void after(gap).then(() => {
            then(() => {
              state.rev += 1;
              tell();
            });
          });
        }
        // An answer with no further wait, so the gap is counted from here.
        return Promise.resolve(update);
      },
      take: async (update) => {
        Y.applyUpdate(copy, update);
        state.rev += 1;
        return Promise.resolve();
      },
    };
    return { copy, server, start: tell };
  }

  it.each(gaps)('fetches a change the server tells of %i microtasks on', async (gap) => {
    const doc = new Y.Doc();
    const { copy, server, start } = serverThat(gap, (tell) => {
      copy.getMap('receipt').set('title', 'Dinner');
      tell();
    });
    syncRoomDoc(doc, { server, scheduler: fakeScheduler(), onError: vi.fn() });

    start();
    await settled();

    expect(doc.getMap('receipt').toJSON()).toStrictEqual({ title: 'Dinner' });
  });

  it.each(gaps)('sends an edit made %i microtasks on', async (gap) => {
    const doc = new Y.Doc();
    const { copy, server, start } = serverThat(gap, () => {
      doc.getMap('receipt').set('title', 'Dinner');
    });
    const sync = syncRoomDoc(doc, { server, scheduler: fakeScheduler(), onError: vi.fn() });
    const idle = vi.fn<() => void>();

    start();
    await settled();
    sync.whenIdle(idle);

    expect(copy.getMap('receipt').toJSON()).toStrictEqual({ title: 'Dinner' });
    expect(idle).toHaveBeenCalledOnce();
  });
});

describe('syncRoomDoc', () => {
  describe('fetching', () => {
    it('asks nothing until the server first says its version, then fetches what the server has', async () => {
      const room = fakeServer({ reached: false });
      write(room.copy, 'title', 'Dinner');
      const { doc } = phone(room);

      await room.quiet();
      expect(room.asked).toStrictEqual([]);
      expect(read(doc)).toStrictEqual({});

      room.reach();
      await room.quiet();
      expect(read(doc)).toStrictEqual({ title: 'Dinner' });
      expect(room.asked).toStrictEqual(['missing']);
    });

    it('fetches again each time the server says its copy changed', async () => {
      const room = fakeServer();
      const { doc } = phone(room);
      await room.quiet();

      write(room.copy, 'title', 'Dinner');
      await room.quiet();
      write(room.copy, 'tip', 4);
      await room.quiet();

      expect(read(doc)).toStrictEqual({ title: 'Dinner', tip: 4 });
      expect(room.asked).toStrictEqual(['missing', 'missing', 'missing']);
    });

    it('asks for what its own document lacks, so the server sends only that, not the whole room again', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      write(room.copy, 'tax', 2);
      const { doc } = phone(room);
      await room.quiet();
      const held = Y.encodeStateVector(doc);

      write(room.copy, 'tip', 4);
      await room.quiet();

      expect(room.lacked.map(({ vector }) => vector)).toStrictEqual([
        Y.encodeStateVector(new Y.Doc()),
        held,
      ]);
      expect(room.lacked.map(({ sent }) => Y.decodeUpdate(sent).structs.length)).toStrictEqual([
        2, 1,
      ]);
      expect(read(doc)).toStrictEqual({ title: 'Dinner', tax: 2, tip: 4 });
    });

    it('does not send back what it fetched from the server', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      const { doc } = phone(room);
      await room.quiet();

      write(room.copy, 'tip', 4);
      await room.quiet();

      expect(read(doc)).toStrictEqual({ title: 'Dinner', tip: 4 });
      expect(room.asked).not.toContain('take');
    });

    it('fetches a deletion, which leaves the state vector as it was, since the server counted a change', async () => {
      const room = fakeServer();
      const ana = phone(room);
      const bo = phone(room);
      write(ana.doc, 'title', 'Dinner');
      write(ana.doc, 'tip', 4);
      await room.quiet();
      expect(read(bo.doc)).toStrictEqual({ title: 'Dinner', tip: 4 });
      const before = room.version();

      ana.doc.getMap('receipt').delete('tip');
      await room.quiet();

      expect(room.version().vector).toStrictEqual(before.vector);
      expect(room.version().rev).toBe(before.rev + 1);
      expect(read(bo.doc)).toStrictEqual({ title: 'Dinner' });
    });
  });

  describe('sending', () => {
    it('sends an edit made here to the server', async () => {
      const room = fakeServer();
      const { doc } = phone(room);
      await room.quiet();

      write(doc, 'title', 'Dinner');
      await room.quiet();

      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
    });

    it('sends an edit made before the server first said its version, once it has', async () => {
      const room = fakeServer({ reached: false });
      const { doc } = phone(room);

      write(doc, 'title', 'Dinner');
      await room.quiet();
      expect(room.asked).toStrictEqual([]);

      room.reach();
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
    });

    it('sends only what the server lacks, not the whole document', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      write(room.copy, 'tax', 2);
      const { doc } = phone(room);
      await room.quiet();

      write(doc, 'tip', 4);
      await room.quiet();

      expect(room.taken.map((update) => Y.decodeUpdate(update).structs.length)).toStrictEqual([1]);
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner', tax: 2, tip: 4 });
    });

    it('sends a deletion made here, which no state vector counts', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      write(room.copy, 'tip', 4);
      const { doc } = phone(room);
      await room.quiet();

      doc.getMap('receipt').delete('tip');
      await room.quiet();

      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
    });

    it('sends once what a restored document holds, with no new edit, in case the server never got it', async () => {
      const room = fakeServer();
      const restored = new Y.Doc();
      write(restored, 'title', 'Saved on this phone');

      phone(room, restored);
      await room.quiet();

      expect(read(room.copy)).toStrictEqual({ title: 'Saved on this phone' });
      expect(room.asked.filter((kind) => kind === 'take')).toStrictEqual(['take']);
    });

    it('sends what a restored document holds only once when the server has it all already', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      const restored = new Y.Doc();
      Y.applyUpdate(restored, Y.encodeStateAsUpdate(room.copy));

      phone(room, restored);
      await room.quiet();

      expect(room.asked).toStrictEqual(['missing', 'take']);
    });

    it('sends nothing for a document nothing was written to', async () => {
      const room = fakeServer();

      phone(room);
      await room.quiet();

      expect(room.asked).toStrictEqual(['missing']);
    });

    it('sends an edit made while an earlier one is on its way', async () => {
      const room = fakeServer();
      const { doc } = phone(room);
      await room.quiet();
      const release = room.hold();

      write(doc, 'title', 'Dinner');
      await room.quiet();
      write(doc, 'tip', 4);
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({});

      release();
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner', tip: 4 });
    });

    it('sends an edit made while a fetch is on its way', async () => {
      const room = fakeServer();
      const release = room.hold();
      const { doc } = phone(room);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing']);

      write(doc, 'title', 'Dinner');
      release();
      await room.quiet();

      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
    });

    it('brings two documents that sync through one server to the same receipt', async () => {
      const room = fakeServer();
      const ana = phone(room);
      const bo = phone(room);
      await room.quiet();

      // Both name the receipt before either hears of the other's edit, so one name must win.
      write(ana.doc, 'title', "Ana's name for it");
      write(bo.doc, 'title', "Bo's name for it");
      write(ana.doc, 'tip', 4);
      write(bo.doc, 'tax', 2);
      await room.quiet();

      expect(read(ana.doc)).toMatchObject({ tip: 4, tax: 2 });
      expect(read(ana.doc)).toHaveProperty(
        'title',
        expect.stringMatching(/^(Ana|Bo)'s name for it$/),
      );
      expect(read(bo.doc)).toStrictEqual(read(ana.doc));
      expect(read(room.copy)).toStrictEqual(read(ana.doc));
    });
  });

  describe('when the server refuses', () => {
    const refused = new Error('The server refused.');

    it('tells of each refusal, and asks again after 1 s, then twice as long each time, up to 30 s', async () => {
      const room = fakeServer();
      room.fails(refused);
      const { scheduler, onError } = phone(room);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing']);
      expect(onError.mock.calls).toStrictEqual([[refused]]);

      for (const wait of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
        const asked = room.asked.length;
        scheduler.advance(wait - 1);
        await room.quiet();
        expect(room.asked).toHaveLength(asked);
        scheduler.advance(1);
        await room.quiet();
        expect(room.asked).toHaveLength(asked + 1);
      }
      expect(onError.mock.calls).toStrictEqual(Array(8).fill([refused]));
    });

    it('sends an edit the server refused to take again, until it takes it', async () => {
      const room = fakeServer();
      const { doc, scheduler, onError } = phone(room);
      await room.quiet();
      room.fails(refused, 'take');

      write(doc, 'title', 'Dinner');
      await room.quiet();
      scheduler.advance(999);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing', 'take']);
      scheduler.advance(1);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing', 'take', 'take']);
      expect(onError.mock.calls).toStrictEqual([[refused], [refused]]);
      expect(read(room.copy)).toStrictEqual({});

      room.works();
      scheduler.advance(2_000);
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
      expect(onError).toHaveBeenCalledTimes(2);
      expect(scheduler.pending()).toBe(0);
    });

    it('waits 1 s again after the first refusal that follows an answer', async () => {
      const room = fakeServer();
      room.fails(refused);
      const { doc, scheduler } = phone(room);
      await room.quiet();
      scheduler.advance(1_000);
      await room.quiet();
      scheduler.advance(2_000);
      await room.quiet();
      // Three refusals so far, so the next wait is 4 s.
      room.works();
      scheduler.advance(4_000);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing', 'missing', 'missing', 'missing']);

      room.fails(refused);
      write(doc, 'title', 'Dinner');
      await room.quiet();
      expect(room.asked).toHaveLength(5);
      scheduler.advance(999);
      await room.quiet();
      expect(room.asked).toHaveLength(5);
      scheduler.advance(1);
      await room.quiet();
      expect(room.asked).toHaveLength(6);
    });

    it('tries again at once when an edit is made while it waits, and waits only once more', async () => {
      const room = fakeServer();
      const { doc, scheduler, onError } = phone(room);
      await room.quiet();
      room.fails(refused, 'take');
      write(doc, 'title', 'Dinner');
      await room.quiet();
      expect(scheduler.pending()).toBe(1);

      write(doc, 'tip', 4);
      await room.quiet();

      expect(room.asked).toStrictEqual(['missing', 'take', 'take']);
      expect(onError.mock.calls).toStrictEqual([[refused], [refused]]);
      // The wait it was in is over, so only the new one is left.
      expect(scheduler.pending()).toBe(1);
      room.works();
      scheduler.advance(2_000);
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner', tip: 4 });
      expect(room.asked.filter((kind) => kind === 'take')).toHaveLength(3);
    });

    it("tells of a failure to watch the server's version", () => {
      const room = fakeServer();
      const { onError } = phone(room);
      const failed = new Error('The watch failed.');

      room.failWatching(failed);

      expect(onError.mock.calls).toStrictEqual([[failed]]);
    });
  });

  describe('whenFetched', () => {
    it('calls back once the document has what the server had, and never again', async () => {
      const room = fakeServer({ reached: false });
      const { sync } = phone(room);
      const done = vi.fn();

      sync.whenFetched(done);
      await room.quiet();
      expect(done).not.toHaveBeenCalled();

      room.reach();
      await room.quiet();
      expect(done).toHaveBeenCalledOnce();

      write(room.copy, 'title', 'Dinner');
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing', 'missing']);
      expect(done).toHaveBeenCalledOnce();
    });

    it('calls back at once when the document has fetched already', async () => {
      const room = fakeServer();
      const { sync } = phone(room);
      await room.quiet();
      const done = vi.fn();

      sync.whenFetched(done);

      expect(done).toHaveBeenCalledOnce();
    });

    it('waits through a fetch the server refuses, until one is answered', async () => {
      const room = fakeServer();
      room.fails(new Error('The server refused.'));
      const { sync, scheduler } = phone(room);
      const done = vi.fn();
      sync.whenFetched(done);
      await room.quiet();
      expect(done).not.toHaveBeenCalled();

      room.works();
      scheduler.advance(1_000);
      await room.quiet();

      expect(done).toHaveBeenCalledOnce();
    });

    it('stops waiting when told to', async () => {
      const room = fakeServer({ reached: false });
      const { sync } = phone(room);
      const done = vi.fn();

      sync.whenFetched(done)();
      room.reach();
      await room.quiet();

      expect(room.asked).toStrictEqual(['missing']);
      expect(done).not.toHaveBeenCalled();
    });
  });

  describe('whenIdle', () => {
    it('calls back at once when the server has every edit made here', async () => {
      const room = fakeServer();
      const { doc, sync } = phone(room);
      write(doc, 'title', 'Dinner');
      await room.quiet();
      const done = vi.fn();

      sync.whenIdle(done);

      expect(done).toHaveBeenCalledOnce();
    });

    it('waits for the first fetch, before which the document may lack what the server has', async () => {
      const room = fakeServer({ reached: false });
      const { sync } = phone(room);
      const done = vi.fn();

      sync.whenIdle(done);
      await room.quiet();
      expect(done).not.toHaveBeenCalled();

      room.reach();
      await room.quiet();
      expect(done).toHaveBeenCalledOnce();
    });

    it('waits for an edit on its way, and calls back once the server has it, and never again', async () => {
      const room = fakeServer();
      const { doc, sync } = phone(room);
      await room.quiet();
      const release = room.hold();
      write(doc, 'title', 'Dinner');
      const done = vi.fn();

      sync.whenIdle(done);
      await room.quiet();
      expect(done).not.toHaveBeenCalled();

      release();
      await room.quiet();
      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
      expect(done).toHaveBeenCalledOnce();

      write(doc, 'tip', 4);
      await room.quiet();
      expect(done).toHaveBeenCalledOnce();
    });

    it('waits while the server refuses an edit, until it takes it', async () => {
      const room = fakeServer();
      const { doc, sync, scheduler } = phone(room);
      await room.quiet();
      room.fails(new Error('The server refused.'), 'take');
      write(doc, 'title', 'Dinner');
      await room.quiet();
      const done = vi.fn();

      sync.whenIdle(done);
      expect(done).not.toHaveBeenCalled();

      room.works();
      scheduler.advance(1_000);
      await room.quiet();
      expect(done).toHaveBeenCalledOnce();
    });

    it('stops waiting when told to', async () => {
      const room = fakeServer();
      const { doc, sync } = phone(room);
      await room.quiet();
      const release = room.hold();
      write(doc, 'title', 'Dinner');
      const done = vi.fn();

      sync.whenIdle(done)();
      release();
      await room.quiet();

      expect(read(room.copy)).toStrictEqual({ title: 'Dinner' });
      expect(done).not.toHaveBeenCalled();
    });
  });

  describe('stop', () => {
    it('sends and fetches nothing more once stopped', async () => {
      const room = fakeServer();
      const { doc, sync } = phone(room);
      await room.quiet();

      sync.stop();
      write(doc, 'title', 'Dinner');
      write(room.copy, 'tip', 4);
      await room.quiet();

      expect(room.asked).toStrictEqual(['missing']);
      expect(room.watching()).toBe(0);
      expect(read(doc)).toStrictEqual({ title: 'Dinner' });
      expect(read(room.copy)).toStrictEqual({ tip: 4 });
    });

    it('asks nothing when it stops before the server first says its version', async () => {
      const room = fakeServer();
      const { sync } = phone(room);

      sync.stop();
      await room.quiet();

      expect(room.watching()).toBe(0);
      expect(room.asked).toStrictEqual([]);
    });

    it('cancels the retry it was waiting for', async () => {
      const room = fakeServer();
      room.fails(new Error('The server refused.'));
      const { sync, scheduler } = phone(room);
      await room.quiet();
      expect(scheduler.pending()).toBe(1);

      sync.stop();

      expect(scheduler.pending()).toBe(0);
      scheduler.advance(30_000);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing']);
    });

    it('applies nothing a fetch answers after it stopped', async () => {
      const room = fakeServer();
      write(room.copy, 'title', 'Dinner');
      const release = room.hold();
      const { doc, sync } = phone(room);
      const done = vi.fn();
      sync.whenFetched(done);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing']);

      sync.stop();
      release();
      await room.quiet();

      expect(read(doc)).toStrictEqual({});
      expect(done).not.toHaveBeenCalled();
      expect(room.asked).toStrictEqual(['missing']);
    });

    it('asks nothing more when a request on its way is refused after it stopped', async () => {
      const room = fakeServer();
      const release = room.hold();
      const { sync, scheduler } = phone(room);
      await room.quiet();

      sync.stop();
      room.fails(new Error('The server refused.'));
      release();
      await room.quiet();

      expect(scheduler.pending()).toBe(0);
      scheduler.advance(30_000);
      await room.quiet();
      expect(room.asked).toStrictEqual(['missing']);
    });

    it('listens to the document no more, so one that outlives it keeps nothing of it', () => {
      const room = fakeServer();
      const doc = new Y.Doc();
      const on = vi.spyOn(doc, 'on');
      const off = vi.spyOn(doc, 'off');
      const { sync } = phone(room, doc);
      expect(on.mock.calls.map(([event]) => event)).toStrictEqual(['update']);

      sync.stop();

      expect(off.mock.calls).toStrictEqual(on.mock.calls);
    });
  });
});
