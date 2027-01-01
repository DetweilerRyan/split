import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { RETRY_DELAYS_MS, type RoomDocServer, syncRoomDoc } from './roomDocSync';
import { fakeRoomDocServer, peopleIn } from './roomDocSync.testing';

/** A phone syncing its document with `server`. */
function phone(server: RoomDocServer) {
  const doc = new Y.Doc();
  const on = {
    serverDoc: vi.fn<() => void>(),
    refused: vi.fn<(reason: unknown) => void>(),
    failed: vi.fn<(error: unknown) => void>(),
  };
  const scheduler = fakeScheduler();
  return { doc, on, scheduler, sync: syncRoomDoc(doc, server, on, scheduler) };
}

/** What a sync is told of, for a test that reads none of it. */
const unheard = { serverDoc: () => {}, refused: () => {}, failed: () => {} };

/** Lets every push already started finish. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("a phone's copy of a room", () => {
  it('takes what the server holds when it opens', () => {
    const { server, hears } = fakeRoomDocServer();
    hears('a', 'Ana');

    const { doc, on } = phone(server);

    expect(peopleIn(doc)).toEqual({ a: 'Ana' });
    expect(on.serverDoc).toHaveBeenCalledOnce();
  });

  it("says the server's document is in once it is", () => {
    const { server, hears } = fakeRoomDocServer();
    hears('a', 'Ana');
    const doc = new Y.Doc();
    const seen: unknown[] = [];

    syncRoomDoc(
      doc,
      server,
      { ...unheard, serverDoc: () => seen.push(peopleIn(doc)) },
      fakeScheduler(),
    );

    expect(seen).toEqual([{ a: 'Ana' }]);
  });

  it('hears a room nothing was written to, and has nothing to send it', async () => {
    const { server, net } = fakeRoomDocServer();

    const { on, sync } = phone(server);
    await settled();

    expect(on.serverDoc).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(true);
    expect(net.made).toBe(false);
  });

  it('takes what other phones write, as the server sends it', () => {
    const { server, hears } = fakeRoomDocServer();
    const { doc } = phone(server);

    hears('b', 'Bob');

    expect(peopleIn(doc)).toEqual({ b: 'Bob' });
  });

  it("sends the server this phone's edits, and no more than it lacks", async () => {
    const { server, room, hears } = fakeRoomDocServer();
    hears('a', 'Ana');
    const sent: Uint8Array[] = [];
    const { doc } = phone({
      ...server,
      push: async (update) => {
        sent.push(update);
        return server.push(update);
      },
    });

    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob' });
    // What's sent holds Bob alone: a document with only that in it reads as Bob's edit, unplaced.
    const alone = new Y.Doc();
    Y.applyUpdate(alone, sent[0]!);
    expect(peopleIn(alone)).toEqual({ b: 'Bob' });

    // And after the server has that, the next holds only what came since.
    doc.getMap('people').set('c', 'Cy');
    await settled();
    expect(Y.decodeUpdate(sent[1]!).structs).toHaveLength(1);
  });

  it("has an edit the server lacks while its one push hasn't been answered", async () => {
    const { server, net, online } = fakeRoomDocServer();
    const { doc, sync } = phone(server);
    net.offline = true;

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(sync.idle()).toBe(false);

    online();
    await settled();
    expect(sync.idle()).toBe(true);
  });

  it('sends a deletion made offline, which a restored copy holds and no state vector shows', async () => {
    const { server, room, net, hears } = fakeRoomDocServer();
    hears('a', 'Ana');
    hears('b', 'Bob');
    // The phone's saved copy of the room, with Bob deleted while it was offline.
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(room));
    doc.getMap('people').delete('b');

    const sync = syncRoomDoc(doc, server, unheard, fakeScheduler());
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana' });
    expect(net.pushes).toBe(1);
    expect(sync.idle()).toBe(true);
  });

  it('holds an edit made before the server answered until it does', async () => {
    const { server, room, net, answers } = fakeRoomDocServer();
    net.silent = true;
    const { doc, sync } = phone(server);

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(net.pushes).toBe(0);
    expect(sync.idle()).toBe(false);

    answers();
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana' });
    expect(sync.idle()).toBe(true);
  });

  it('sends an edit whatever made it, such as a copy restored after syncing began', async () => {
    const { server, room } = fakeRoomDocServer();
    const { doc } = phone(server);
    const saved = new Y.Doc();
    saved.getMap('people').set('a', 'Ana');

    Y.applyUpdate(doc, Y.encodeStateAsUpdate(saved), 'the saved copy');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana' });
  });

  it('sends edits made before the server answered, such as those made offline', async () => {
    const { server, room } = fakeRoomDocServer();
    const doc = new Y.Doc();
    doc.getMap('people').set('a', 'Ana');

    syncRoomDoc(doc, server, unheard, fakeScheduler());
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana' });
  });

  it('sends a deletion', async () => {
    const { server, room, hears } = fakeRoomDocServer();
    hears('a', 'Ana');
    const { doc } = phone(server);

    doc.getMap('people').delete('a');
    await settled();

    expect(peopleIn(room)).toEqual({});
  });

  it('sends one push at a time, and then whatever was edited meanwhile', async () => {
    const { server, room, net, online } = fakeRoomDocServer();
    const { doc, sync } = phone(server);
    net.offline = true;

    doc.getMap('people').set('a', 'Ana');
    doc.getMap('people').set('b', 'Bob');
    doc.getMap('people').set('c', 'Cy');
    await settled();
    expect(net.pushes).toBe(1);
    expect(sync.idle()).toBe(false);

    online();
    await settled();

    expect(net.pushes).toBe(2);
    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob', c: 'Cy' });
    expect(sync.idle()).toBe(true);
  });

  it("doesn't send the server's own document back to it", async () => {
    const { server, net, hears } = fakeRoomDocServer();
    phone(server);

    hears('a', 'Ana');
    await settled();

    expect(net.pushes).toBe(0);
  });

  it('says when it has edits the server lacks, and when it no longer does', async () => {
    const { server } = fakeRoomDocServer();
    const { doc, sync } = phone(server);
    await settled();
    const idle: boolean[] = [];
    sync.onChange(() => idle.push(sync.idle()));

    doc.getMap('people').set('a', 'Ana');
    await settled();

    expect(idle.at(0)).toBe(false);
    expect(idle.at(-1)).toBe(true);
  });

  it("reports a push the server refuses, and sends it again only with this phone's next edit", async () => {
    const { server, room, net, hears } = fakeRoomDocServer();
    const { doc, on, sync } = phone(server);
    net.refusals = 1;

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(on.refused).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(false);

    // Another phone's edit arrives: sending the same push again would only be refused again.
    hears('c', 'Cy');
    await settled();
    expect(net.pushes).toBe(1);

    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob', c: 'Cy' });
    expect(on.refused).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(true);
  });

  it('sends an edit made during a push the server then refuses, with a push of its own', async () => {
    const { server, room, net, online } = fakeRoomDocServer();
    const { doc, on, sync } = phone(server);
    net.offline = true;
    doc.getMap('people').set('a', 'Ana');
    await settled();

    doc.getMap('people').set('b', 'Bob');
    net.refusals = 1;
    online();
    await settled();

    expect(on.refused).toHaveBeenCalledOnce();
    expect(net.pushes).toBe(2);
    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob' });
    expect(sync.idle()).toBe(true);
  });

  it('sends a push that failed again after a wait, and waits longer after each failure', async () => {
    const { server, room, net } = fakeRoomDocServer();
    const { doc, on, scheduler, sync } = phone(server);
    net.failures = 3;

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(on.failed).toHaveBeenCalledOnce();
    expect(on.refused).not.toHaveBeenCalled();
    expect(sync.idle()).toBe(false);

    const pushesAfterEachWait: number[] = [];
    for (const delay of RETRY_DELAYS_MS.slice(0, 3)) {
      scheduler.advance(delay - 1);
      await settled();
      pushesAfterEachWait.push(net.pushes);
      scheduler.advance(1);
      await settled();
      pushesAfterEachWait.push(net.pushes);
    }

    // Each wait ends on its last millisecond, and no sooner.
    expect(pushesAfterEachWait).toEqual([1, 2, 2, 3, 3, 4]);
    expect(on.failed).toHaveBeenCalledTimes(3);
    expect(peopleIn(room)).toEqual({ a: 'Ana' });
    expect(sync.idle()).toBe(true);
    expect(scheduler.pending()).toBe(0);
  });

  it('waits 1 second, then 5, then 30, then 60 from then on', () => {
    expect(RETRY_DELAYS_MS).toEqual([1000, 5000, 30_000, 60_000]);
  });

  it('waits the longest wait again for each failure after the last listed', async () => {
    const { server, net } = fakeRoomDocServer();
    const { doc, scheduler } = phone(server);
    net.failures = Infinity;
    doc.getMap('people').set('a', 'Ana');
    await settled();
    for (const delay of RETRY_DELAYS_MS) {
      scheduler.advance(delay);
      await settled();
    }
    const before = net.pushes;

    scheduler.advance(RETRY_DELAYS_MS.at(-1)! - 1);
    await settled();
    expect(net.pushes).toBe(before);
    scheduler.advance(1);
    await settled();

    expect(net.pushes).toBe(before + 1);
  });

  it('starts the waits over once a push is taken', async () => {
    const { server, net } = fakeRoomDocServer();
    const { doc, scheduler } = phone(server);
    net.failures = 2;
    doc.getMap('people').set('a', 'Ana');
    await settled();
    scheduler.advance(RETRY_DELAYS_MS[0]);
    await settled();
    scheduler.advance(RETRY_DELAYS_MS[1]);
    await settled();

    net.failures = 1;
    doc.getMap('people').set('b', 'Bob');
    await settled();
    const before = net.pushes;
    scheduler.advance(RETRY_DELAYS_MS[0]);
    await settled();

    expect(net.pushes).toBe(before + 1);
  });

  it("sends a push that failed again at once with this phone's next edit or the server's next document", async () => {
    const { server, room, net, hears } = fakeRoomDocServer();
    const { doc, scheduler } = phone(server);
    net.failures = 1;
    doc.getMap('people').set('a', 'Ana');
    await settled();

    hears('c', 'Cy');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', c: 'Cy' });
    // The wait it no longer needs is dropped.
    expect(scheduler.pending()).toBe(0);

    net.failures = 1;
    doc.getMap('people').set('b', 'Bob');
    await settled();
    doc.getMap('people').set('d', 'Di');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob', c: 'Cy', d: 'Di' });
  });

  it('neither watches nor sends once stopped', async () => {
    const { server, net, hears, watching } = fakeRoomDocServer();
    const { doc, sync } = phone(server);

    sync.stop();
    hears('a', 'Ana');
    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(watching()).toBe(0);
    expect(peopleIn(doc)).toEqual({ b: 'Bob' });
    expect(net.pushes).toBe(0);
  });

  it('stops listening to the document once stopped', () => {
    const { server } = fakeRoomDocServer();
    const doc = new Y.Doc();
    const listening = vi.spyOn(doc, 'on');
    const unlistening = vi.spyOn(doc, 'off');
    const sync = syncRoomDoc(doc, server, unheard, fakeScheduler());

    sync.stop();

    expect(listening).toHaveBeenCalledOnce();
    expect(unlistening).toHaveBeenCalledExactlyOnceWith(...listening.mock.calls[0]!);
  });

  it('says nothing of a push refused or failed after it stopped, and waits to send nothing', async () => {
    const { server, net, online } = fakeRoomDocServer();
    const refusing = phone(server);
    net.offline = true;
    refusing.doc.getMap('people').set('a', 'Ana');
    await settled();
    net.refusals = 1;
    refusing.sync.stop();
    online();
    await settled();

    const failing = phone(server);
    net.offline = true;
    failing.doc.getMap('people').set('b', 'Bob');
    await settled();
    net.failures = 1;
    failing.sync.stop();
    online();
    await settled();

    expect(refusing.on.refused).not.toHaveBeenCalled();
    expect(failing.on.failed).not.toHaveBeenCalled();
    expect(failing.scheduler.pending()).toBe(0);
  });

  it('drops the wait before a failed push goes again once stopped', async () => {
    const { server, net } = fakeRoomDocServer();
    const { doc, scheduler, sync } = phone(server);
    net.failures = 1;
    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(scheduler.pending()).toBe(1);

    sync.stop();

    expect(scheduler.pending()).toBe(0);
  });

  it('stops watching once, however often it is stopped', () => {
    const { server } = fakeRoomDocServer();
    const unwatched = vi.fn<() => void>();
    const { sync } = phone({ ...server, watch: () => unwatched });

    sync.stop();
    sync.stop();

    expect(unwatched).toHaveBeenCalledOnce();
  });

  it('sends nothing more, and says nothing more, once stopped during a push', async () => {
    const { server, room, net, online } = fakeRoomDocServer();
    const { doc, sync } = phone(server);
    net.offline = true;
    doc.getMap('people').set('a', 'Ana');
    doc.getMap('people').set('b', 'Bob');
    await settled();
    const said = vi.fn<() => void>();
    sync.onChange(said);

    sync.stop();
    sync.stop();
    online();
    await settled();

    // The push under way arrives, and holds what it held when it was made. Bob's edit stays.
    expect(net.pushes).toBe(1);
    expect(peopleIn(room)).toEqual({ a: 'Ana' });
    expect(said).not.toHaveBeenCalled();
  });
});
