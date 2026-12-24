import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { type RoomDocServer, syncRoomDoc } from './roomDocSync';
import { fakeServer, peopleIn } from './roomDocSync.testing';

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
    const { server, hears } = fakeServer();
    hears('a', 'Ana');

    const { doc, on } = phone(server);

    expect(peopleIn(doc)).toEqual({ a: 'Ana' });
    expect(on.serverDoc).toHaveBeenCalledOnce();
  });

  it('hears a room nothing was written to, and has nothing to send it', async () => {
    const { server, net } = fakeServer();

    const { on, sync } = phone(server);
    await settled();

    expect(on.serverDoc).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(true);
    expect(net.made).toBe(false);
  });

  it('takes what other phones write, as the server sends it', () => {
    const { server, hears } = fakeServer();
    const { doc } = phone(server);

    hears('b', 'Bob');

    expect(peopleIn(doc)).toEqual({ b: 'Bob' });
  });

  it("sends the server this phone's edits, and no more than it lacks", async () => {
    const { server, room, hears } = fakeServer();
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
  });

  it('sends a restored copy once, in case it holds edits made offline', async () => {
    const { server, net, hears } = fakeServer();
    hears('a', 'Ana');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(fakeServer().room));
    doc.getMap('people').set('a', 'Ana');

    const sync = syncRoomDoc(doc, server, { serverDoc: () => {}, refused: () => {} });
    await settled();

    expect(net.pushes).toBe(1);
    expect(sync.idle()).toBe(true);
  });

  it('sends edits made before the server answered, such as those made offline', async () => {
    const { server, room } = fakeServer();
    const doc = new Y.Doc();
    doc.getMap('people').set('a', 'Ana');

    syncRoomDoc(doc, server, { serverDoc: () => {}, refused: () => {} });
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana' });
  });

  it('sends a deletion', async () => {
    const { server, room, hears } = fakeServer();
    hears('a', 'Ana');
    const { doc } = phone(server);

    doc.getMap('people').delete('a');
    await settled();

    expect(peopleIn(room)).toEqual({});
  });

  it('sends one push at a time, and then whatever was edited meanwhile', async () => {
    const { server, room, net, online } = fakeServer();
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
    const { server, net, hears } = fakeServer();
    phone(server);

    hears('a', 'Ana');
    await settled();

    expect(net.pushes).toBe(0);
  });

  it('says when it has edits the server lacks, and when it no longer does', async () => {
    const { server } = fakeServer();
    const { doc, sync } = phone(server);
    await settled();
    const idle: boolean[] = [];
    sync.onChange(() => idle.push(sync.idle()));

    doc.getMap('people').set('a', 'Ana');
    await settled();

    expect(idle.at(0)).toBe(false);
    expect(idle.at(-1)).toBe(true);
  });

  it('reports a push the server refuses, and sends its edits with the next', async () => {
    const { server, room, net } = fakeServer();
    const { doc, on, sync } = phone(server);
    net.refuses = true;

    doc.getMap('people').set('a', 'Ana');
    await settled();
    expect(on.refused).toHaveBeenCalledOnce();
    expect(sync.idle()).toBe(false);

    net.refuses = false;
    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(peopleIn(room)).toEqual({ a: 'Ana', b: 'Bob' });
    expect(sync.idle()).toBe(true);
  });

  it('neither watches nor sends once stopped', async () => {
    const { server, net, hears, watching } = fakeServer();
    const { doc, sync } = phone(server);

    sync.stop();
    hears('a', 'Ana');
    doc.getMap('people').set('b', 'Bob');
    await settled();

    expect(watching()).toBe(0);
    expect(peopleIn(doc)).toEqual({ b: 'Bob' });
    expect(net.pushes).toBe(0);
  });
});
