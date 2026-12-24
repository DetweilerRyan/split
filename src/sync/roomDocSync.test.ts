import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { type RoomDocServer, syncRoomDoc } from './roomDocSync';
import { fakeRoomDocServer, peopleIn } from './roomDocSync.testing';

/** A phone syncing its document with `server`. */
function phone(server: RoomDocServer) {
  const doc = new Y.Doc();
  const on = { serverDoc: vi.fn<() => void>(), refused: vi.fn<(error: unknown) => void>() };
  return { doc, on, sync: syncRoomDoc(doc, server, on) };
}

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

    syncRoomDoc(doc, server, { serverDoc: () => seen.push(peopleIn(doc)), refused: () => {} });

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
        await server.push(update);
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

    const sync = syncRoomDoc(doc, server, { serverDoc: () => {}, refused: () => {} });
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

    syncRoomDoc(doc, server, { serverDoc: () => {}, refused: () => {} });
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
    net.refuses = true;

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(on.refused).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(false);

    // Another phone's edit arrives: sending the same push again would only be refused again.
    net.refuses = false;
    hears('c', 'Cy');
    await settled();
    expect(net.pushes).toBe(1);

    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob', c: 'Cy' });
    expect(on.refused).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(true);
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
