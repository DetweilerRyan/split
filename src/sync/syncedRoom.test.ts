import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { idsInTurn } from './receiptStore.testing';
import { fakeRoomDocServer } from './roomDocSync.testing';
import { type ServerLink, type SyncedRoomConfig, openSyncedRoom } from './syncedRoom';

/** A room's waits: offline after 5 seconds, and a failed push again after 2, then every 9. */
const config: SyncedRoomConfig = { offlineAfterMs: 5000, retryAfterMs: [2000], thenEveryMs: 9000 };

/**
 * A link to the server that a test takes up and down by hand. It starts never having connected,
 * unless `up`.
 */
function fakeLink(up = false) {
  const state = { connected: up, everConnected: up };
  const listeners = new Set<() => void>();
  const link: ServerLink = {
    state: () => ({ ...state }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  function goes(connected: boolean): void {
    state.connected = connected;
    state.everConnected ||= connected;
    for (const listener of listeners) listener();
  }
  /** The link says it may have changed, as the data service's client does on each try to reconnect, and hasn't. */
  function repeats(): void {
    goes(state.connected);
  }
  return { link, goes, repeats, listening: () => listeners.size };
}

/** A room opened on a phone, against a fake server, link and clock. */
async function opened(options: { readonly saved?: Y.Doc; readonly linkUp?: boolean } = {}) {
  const server = fakeRoomDocServer();
  const { link, goes, repeats, listening } = fakeLink(options.linkUp);
  const scheduler = fakeScheduler();
  const onRefused = vi.fn<(reason: unknown) => void>();
  const onFailed = vi.fn<(error: unknown) => void>();
  const room = await openSyncedRoom(config, {
    restore: async (doc) => {
      if (options.saved !== undefined) Y.applyUpdate(doc, Y.encodeStateAsUpdate(options.saved));
      await Promise.resolve();
    },
    server: server.server,
    link,
    scheduler,
    onRefused,
    onFailed,
    ...idsInTurn(),
  });
  const { store } = room.provider;
  return { room, store, server, goes, repeats, listening, scheduler, onRefused, onFailed };
}

/** Lets every push already started finish. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('opening a room', () => {
  it('fails, and opens nothing, when the saved copy can’t be restored', async () => {
    const { link, listening } = fakeLink();
    const made: Y.Doc[] = [];

    await expect(
      openSyncedRoom(config, {
        restore: async (doc) => {
          made.push(doc);
          return Promise.reject(new Error('no database'));
        },
        server: fakeRoomDocServer().server,
        link,
        scheduler: fakeScheduler(),
        onRefused: () => {},
        onFailed: () => {},
        ...idsInTurn(),
      }),
    ).rejects.toThrow('no database');
    expect(listening()).toBe(0);
    expect(made.map((doc) => doc.isDestroyed)).toEqual([true]);
  });

  it.each<readonly [string, SyncedRoomConfig]>([
    ['the wait before the room counts as offline', { ...config, offlineAfterMs: 0.5 }],
    ['a wait before a failed push goes again', { ...config, retryAfterMs: [2000, -1] }],
    ['the wait after every later failure', { ...config, thenEveryMs: 2 ** 31 }],
  ])('refuses %s when no timer keeps it, before it restores anything', async (_wait, unkept) => {
    const restore = vi.fn<() => Promise<void>>();

    await expect(
      openSyncedRoom(unkept, {
        restore,
        server: fakeRoomDocServer().server,
        link: fakeLink().link,
        scheduler: fakeScheduler(),
        onRefused: () => {},
        onFailed: () => {},
        ...idsInTurn(),
      }),
    ).rejects.toThrow(RangeError);
    expect(restore).not.toHaveBeenCalled();
  });
});

describe('which copy of the receipt the phone holds', () => {
  it("is the room's own once the server has answered, for a phone that held none", async () => {
    const server = fakeRoomDocServer();
    server.net.silent = true;
    const { link } = fakeLink();
    const room = await openSyncedRoom(config, {
      restore: async () => Promise.resolve(),
      server: server.server,
      link,
      scheduler: fakeScheduler(),
      onRefused: () => {},
      onFailed: () => {},
      ...idsInTurn(),
    });
    expect(room.provider.store.getSnapshot().copy).toBe('none');

    server.answers();

    expect(room.provider.store.getSnapshot().copy).toBe('current');
  });

  it('is the saved one for a phone that kept the room, which it sends the server', async () => {
    const saved = new Y.Doc();
    saved.getMap('meta').set('restaurant', 'Da Enzo');
    const server = fakeRoomDocServer();
    server.net.silent = true;
    const room = await openSyncedRoom(config, {
      restore: async (doc) => {
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(saved));
        await Promise.resolve();
      },
      server: server.server,
      link: fakeLink().link,
      scheduler: fakeScheduler(),
      onRefused: () => {},
      onFailed: () => {},
      ...idsInTurn(),
    });
    expect(room.provider.store.getSnapshot().copy).toBe('saved');

    server.answers();
    await settled();

    expect(room.provider.store.getSnapshot().copy).toBe('current');
    expect(server.room.getMap('meta').get('restaurant')).toBe('Da Enzo');
  });
});

describe("who's here", () => {
  it('is opening until the phone reaches the server, then the others the server lists', async () => {
    const { room, store, goes } = await opened();
    const ana = store.addParticipant('Ana');
    const bob = store.addParticipant('Bob');
    room.provider.setYou(ana?.id ?? null);
    room.provider.setOnline([ana?.id ?? '', bob?.id ?? '']);
    expect(store.getSnapshot().whoIsHere).toEqual({ status: 'opening' });

    goes(true);

    expect(store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [{ id: bob?.id, name: 'Bob', participantId: bob?.id }],
    });
  });

  it('shows nobody as here on waking, until the server lists them again', async () => {
    const { room, store, goes } = await opened();
    const bob = store.addParticipant('Bob');
    goes(true);
    room.provider.setOnline([bob?.id ?? '']);
    expect(store.getSnapshot().whoIsHere).toMatchObject({ here: [{ name: 'Bob' }] });

    room.disconnect();
    room.reconnect();

    expect(store.getSnapshot().whoIsHere).toEqual({ status: 'online', here: [] });

    room.provider.setOnline([bob?.id ?? '']);

    expect(store.getSnapshot().whoIsHere).toMatchObject({ here: [{ name: 'Bob' }] });
  });

  it('counts you among the others until the room view says who you are', async () => {
    const { room, store, goes } = await opened();
    const ana = store.addParticipant('Ana');
    goes(true);
    room.provider.setOnline([ana?.id ?? '']);
    expect(store.getSnapshot().whoIsHere).toMatchObject({ here: [{ name: 'Ana' }] });

    room.provider.setYou(ana?.id ?? null);

    expect(store.getSnapshot().whoIsHere).toEqual({ status: 'online', here: [] });
  });

  it('shows a person under their new name when the receipt renames them', async () => {
    const { room, store, goes } = await opened();
    const bob = store.addParticipant('Bob');
    goes(true);
    room.provider.setOnline([bob?.id ?? '']);

    store.renameParticipant(bob!.id, 'Rob');

    expect(store.getSnapshot().whoIsHere).toMatchObject({ here: [{ name: 'Rob' }] });
  });

  it('is reconnecting when the phone loses touch, and offline after the wait, keeping who was here', async () => {
    const { room, store, goes, scheduler } = await opened();
    const bob = store.addParticipant('Bob');
    goes(true);
    room.provider.setOnline([bob?.id ?? '']);

    goes(false);
    room.provider.setOnline([]);
    expect(store.getSnapshot().whoIsHere).toMatchObject({
      status: 'reconnecting',
      here: [{ name: 'Bob' }],
    });

    scheduler.advance(4999);
    expect(store.getSnapshot().whoIsHere.status).toBe('reconnecting');
    scheduler.advance(1);

    expect(store.getSnapshot().whoIsHere).toMatchObject({
      status: 'offline',
      wereHere: [{ name: 'Bob' }],
    });
  });

  it('is online again, with the wait called off, when the phone is back in time', async () => {
    const { store, goes, scheduler } = await opened();
    goes(true);
    goes(false);

    goes(true);
    scheduler.advance(60_000);

    expect(store.getSnapshot().whoIsHere).toEqual({ status: 'online', here: [] });
    expect(scheduler.pending()).toBe(0);
  });

  it('counts its wait from when the phone lost touch, however often the link says it may have changed', async () => {
    const { store, goes, repeats, scheduler } = await opened();
    goes(true);
    goes(false);
    scheduler.advance(4000);

    repeats();
    scheduler.advance(1000);

    expect(store.getSnapshot().whoIsHere.status).toBe('offline');

    repeats();

    expect(store.getSnapshot().whoIsHere.status).toBe('offline');
  });

  it('is online from the start on a link that is already up', async () => {
    const { store } = await opened({ linkUp: true });

    expect(store.getSnapshot().whoIsHere).toEqual({ status: 'online', here: [] });
  });

  it('starts its wait when woken on a link that is already down', async () => {
    const { room, store, goes, scheduler } = await opened();
    goes(true);
    room.disconnect();
    goes(false);

    room.reconnect();
    expect(store.getSnapshot().whoIsHere.status).toBe('reconnecting');
    scheduler.advance(5000);

    expect(store.getSnapshot().whoIsHere.status).toBe('offline');
  });

  it('starts its wait again when woken on a link that is still down', async () => {
    const { room, store, goes, scheduler } = await opened();
    goes(true);
    goes(false);
    room.disconnect();

    room.reconnect();
    scheduler.advance(5000);

    expect(store.getSnapshot().whoIsHere.status).toBe('offline');
  });

  it('starts its wait afresh each time the phone loses touch', async () => {
    const { store, goes, scheduler } = await opened();
    goes(true);
    goes(false);
    scheduler.advance(5000);
    expect(store.getSnapshot().whoIsHere.status).toBe('offline');

    goes(true);
    goes(false);

    expect(store.getSnapshot().whoIsHere.status).toBe('reconnecting');
  });

  it('tells the screens nothing when nothing they show changed', async () => {
    const { room, store, goes } = await opened();
    goes(true);
    const told = vi.fn<() => void>();
    store.subscribe(told);

    room.provider.setOnline([]);
    room.provider.setYou(null);

    expect(told).not.toHaveBeenCalled();
  });
});

describe('an open room', () => {
  it("says at once that the server has every edit, when it has, and once it has, when it hasn't", async () => {
    const { room, store, server } = await opened();
    const atOnce = vi.fn<() => void>();
    room.whenIdle(atOnce);
    expect(atOnce).toHaveBeenCalledOnce();

    server.net.offline = true;
    store.addParticipant('Ana');
    await settled();
    const later = vi.fn<() => void>();
    room.whenIdle(later);
    expect(later).not.toHaveBeenCalled();

    server.online();
    await settled();

    expect(later).toHaveBeenCalledOnce();
  });

  it('says so once, and not while an edit is still unsent', async () => {
    const { room, store, server } = await opened();
    server.net.offline = true;
    store.addParticipant('Ana');
    await settled();
    const done = vi.fn<() => void>();
    room.whenIdle(done);

    // Another edit, and neither has reached the server.
    store.addParticipant('Bob');
    await settled();
    expect(done).not.toHaveBeenCalled();

    server.online();
    await settled();
    store.addParticipant('Cal');
    await settled();

    expect(done).toHaveBeenCalledOnce();
  });

  it('stops waiting to say so when told to', async () => {
    const { room, store, server } = await opened();
    server.net.offline = true;
    store.addParticipant('Ana');
    await settled();
    const done = vi.fn<() => void>();

    room.whenIdle(done)();
    server.online();
    await settled();

    expect(done).not.toHaveBeenCalled();
  });

  it('stops syncing while disconnected, keeps its edits, and sends them once reconnected', async () => {
    const { room, store, server, listening, scheduler, goes } = await opened();
    goes(true);
    goes(false);

    room.disconnect();
    store.addParticipant('Ana');
    await settled();
    expect(server.watching()).toBe(0);
    expect(listening()).toBe(0);
    expect(scheduler.pending()).toBe(0);
    expect(server.net.pushes).toBe(0);
    const idle = vi.fn<() => void>();
    room.whenIdle(idle);
    expect(idle).toHaveBeenCalledOnce();

    room.reconnect();
    room.reconnect();
    await settled();

    expect(server.watching()).toBe(1);
    expect(server.room.getArray('joinOrder')).toHaveLength(1);
  });

  it('reports an edit the server refuses', async () => {
    const { store, server, onRefused } = await opened();
    server.net.refusals = 1;

    store.addParticipant('Ana');
    await settled();

    expect(onRefused).toHaveBeenCalledOnce();
  });

  it('reports an edit that fails to send, and sends it again after its first wait', async () => {
    const { store, server, scheduler, onFailed, onRefused } = await opened();
    server.net.failures = 1;

    store.addParticipant('Ana');
    await settled();
    expect(onFailed).toHaveBeenCalledOnce();

    scheduler.advance(1999);
    await settled();
    expect(server.net.pushes).toBe(1);
    expect(server.room.getArray('joinOrder')).toHaveLength(0);
    scheduler.advance(1);
    await settled();

    expect(server.net.pushes).toBe(2);
    expect(server.room.getArray('joinOrder')).toHaveLength(1);
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('waits the later wait to send an edit again, once its first waits are used up', async () => {
    const { store, server, scheduler, onFailed } = await opened();
    server.net.failures = 2;

    store.addParticipant('Ana');
    await settled();
    scheduler.advance(2000);
    await settled();
    expect(onFailed).toHaveBeenCalledTimes(2);

    scheduler.advance(8999);
    await settled();
    expect(server.net.pushes).toBe(2);
    scheduler.advance(1);
    await settled();

    expect(server.net.pushes).toBe(3);
    expect(server.room.getArray('joinOrder')).toHaveLength(1);
  });

  it('stops for good, and closes its document, when left', async () => {
    const { room, store, server, goes, listening } = await opened();
    goes(true);
    const told = vi.fn<() => void>();
    store.subscribe(told);

    room.leave();
    goes(false);

    expect(server.watching()).toBe(0);
    expect(listening()).toBe(0);
    expect(room.provider.doc.isDestroyed).toBe(true);
    expect(told).not.toHaveBeenCalled();
  });
});
