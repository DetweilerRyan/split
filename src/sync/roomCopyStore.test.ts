import { assert, describe, expect, it, vi } from 'vitest';

import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { createParticipantId, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { createRoomId } from '@/domain/room/roomId';
import { editRoom, showRoom } from '@/domain/room/sharedRoom';
import {
  type SharedCopy,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  missing,
  receive,
  versionOf,
} from '@/utils/shared-document/sharedDocument';

import { type RoomCopyStorage, type RoomServer, openRoomCopy } from './roomCopyStore';

const roomId = createRoomId(() => crypto.randomUUID());
function newPerson() {
  return createParticipantId(() => crypto.randomUUID());
}
const fries = itemIdSchema.parse('fries');

/**
 * A server that holds one room, as convex/rooms.ts does, and can be cut off from every phone. Like
 * it, this takes single changes only, and sends a copy over `wholePast` changes behind the whole
 * state.
 */
function fakeServer({ wholePast = 500 } = {}) {
  let copy = emptyCopy();
  let online = true;
  let back: (() => void)[] = [];
  const watchers = new Set<() => void>();
  function connected() {
    return online ? Promise.resolve() : new Promise<void>((resolve) => back.push(resolve));
  }
  function tell() {
    if (online) for (const watcher of watchers) watcher();
  }
  const server: RoomServer = {
    watchVersion(onVersion) {
      function watcher() {
        onVersion(JSON.stringify(versionOf(copy)));
      }
      watchers.add(watcher);
      if (online) watcher();
      return () => watchers.delete(watcher);
    },
    async messageFor(theirs) {
      await connected();
      const version: unknown = JSON.parse(theirs);
      const behind = missing(versionOf(copy), version).reduce(
        (sum, { after, upTo }) => sum + upTo - after,
        0,
      );
      return JSON.stringify(messageFor(behind > wholePast ? compact(copy) : copy, version));
    },
    async take(message) {
      await connected();
      const sent = JSON.parse(message) as { readonly kind: string };
      if (sent.kind !== 'changes') return;
      copy = receive(copy, sent);
      tell();
    },
  };
  return {
    server,
    names: () => showRoom(copy).participants.map(({ name }) => name),
    replace: (next: SharedCopy) => {
      copy = next;
      tell();
    },
    copy: () => copy,
    watchers,
    disconnect: () => {
      online = false;
    },
    /** Forgets what waits to be sent, as when the pages that asked are gone. */
    pagesGone: () => {
      back = [];
    },
    reconnect: () => {
      online = true;
      for (const resolve of back) resolve();
      back = [];
      tell();
    },
  };
}

/** A device's storage, in memory, which stores a clone as IndexedDB does. */
function fakeStorage(initial?: unknown) {
  let stored = initial;
  const storage: RoomCopyStorage = {
    update: (_roomId, change) =>
      Promise.resolve().then(() => {
        const next = change(structuredClone(stored));
        if (next !== null) stored = structuredClone<unknown>(next);
      }),
  };
  return { storage, stored: () => stored };
}

let phones = 0;
async function open(server: RoomServer, storage = fakeStorage().storage) {
  const onError = vi.fn<(error: unknown) => void>();
  const phone = `phone-${String(++phones)}`;
  const store = await openRoomCopy(roomId, { server, storage, newPhoneId: () => phone, onError });
  return {
    ...store,
    onError,
    names: () => store.state().room.participants.map(({ name }) => name),
    join: (name: string) => store.edit({ kind: 'addPerson', person: newPerson(), name }),
  };
}

describe('openRoomCopy', () => {
  it('shows a change at once, and then on every other phone in the room', async () => {
    const { server } = fakeServer();
    const [ana, bob] = [await open(server), await open(server)];
    expect(ana.join('Ana')).toBe(true);
    expect(ana.names()).toEqual(['Ana']);
    expect(ana.state().synced).toBe(false);
    await vi.waitFor(() => expect(bob.names()).toEqual(['Ana']));
    await vi.waitFor(() => expect(ana.state().synced).toBe(true));
  });

  it('merges what phones changed offline once they reconnect', async () => {
    const { server, disconnect, reconnect } = fakeServer();
    const [ana, bob] = [await open(server), await open(server)];
    disconnect();
    ana.join('Ana');
    bob.join('Bob');
    bob.edit({
      kind: 'seed',
      seed: receiptSeedSchema.decode({
        title: 'Trattoria',
        items: [{ id: fries, name: 'Frites', en: 'Fries', eur: 0 }],
        total: 0,
        cardTipEur: 0,
        cashTipEur: 0,
        bankUsd: 0,
        roster: [],
      }),
      people: [],
    });
    expect([ana.names(), bob.names()]).toEqual([['Ana'], ['Bob']]);
    reconnect();
    await vi.waitFor(() => expect(ana.state().room.participants).toHaveLength(2));
    await vi.waitFor(() => expect(bob.state().room).toEqual(ana.state().room));
    expect(ana.state().room.items.map(({ name }) => name)).toEqual(['Frites']);
  });

  it('refuses a change the room cannot hold, and shows nothing of it', async () => {
    const phone = await open(fakeServer().server);
    expect(phone.join('  ')).toBe(false);
    expect(phone.names()).toEqual([]);
  });

  it('gives the same person and item after a save, and after an edit to someone else', async () => {
    const phone = await open(fakeServer().server);
    phone.join('Ana');
    phone.join('Bob');
    phone.edit({
      kind: 'seed',
      seed: receiptSeedSchema.decode({
        title: 'Trattoria',
        items: [{ id: fries, name: 'Fries', en: 'Fries', eur: 0 }],
        total: 0,
        cardTipEur: 0,
        cashTipEur: 0,
        bankUsd: 0,
        roster: [],
      }),
      people: [],
    });
    const before = phone.state().room;
    await vi.waitFor(() => expect(phone.state().synced).toBe(true));
    // Saving joined the copy with the stored one, which rebuilds every row.
    const saved = phone.state().room;
    const bob = before.participants[1]?.id;
    assert(bob !== undefined);
    phone.edit({ kind: 'renamePerson', person: bob, name: 'Robert' });
    await vi.waitFor(() => expect(phone.state().synced).toBe(true));
    const after = phone.state().room;

    expect(saved.participants[0]).toBe(before.participants[0]);
    expect(saved.participants).toBe(before.participants);
    expect(saved.items).toBe(before.items);
    expect(after.participants.map(({ name }) => name)).toStrictEqual(['Ana', 'Robert']);
    expect(after.participants[0]).toBe(before.participants[0]);
    expect(after.items[0]).toBe(before.items[0]);
    expect(after.items).toBe(before.items);
  });

  it('keeps a date as what it is, and a website: on another phone, in storage, and after a reload', async () => {
    const { server } = fakeServer();
    const { storage, stored } = fakeStorage();
    const [first, other] = [await open(server, storage), await open(server)];
    const seed = receiptSeedSchema.decode({
      title: 'Trattoria',
      items: [{ id: 'pain', name: 'Pain', en: 'Bread', eur: 3 }],
      total: 3,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [],
      website: 'daenzoal29.com',
      purchasedAt: '2026-12-01T20:15',
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.1,
      rateDate: '2026-12-01',
    });
    const shown = {
      website: {
        kind: 'valid',
        value: { text: 'daenzoal29.com', href: 'https://daenzoal29.com/' },
      },
      purchasedAt: {
        kind: 'valid',
        value: { kind: 'dateTime', dateTime: Temporal.PlainDateTime.from('2026-12-01T20:15') },
      },
      rateDate: { kind: 'valid', value: Temporal.PlainDate.from('2026-12-01') },
    };
    expect(first.edit({ kind: 'seed', seed, people: [] })).toBe(true);
    const before = first.state().room;
    await vi.waitFor(() => expect(first.state().synced).toBe(true));
    await vi.waitFor(() => expect(other.state().room).toMatchObject(shown));
    await first.close();
    const again = await open(server, storage);

    expect(first.onError).not.toHaveBeenCalled();
    expect(before).toMatchObject(shown);
    // Saving joined the copy with the stored one, which makes each date anew.
    expect(first.state().room.purchasedAt).toBe(before.purchasedAt);
    expect(first.state().room.website).toBe(before.website);
    expect(again.state().room).toMatchObject(shown);
    // Storage takes only what it can clone, which a date isn't.
    expect(JSON.stringify(stored())).toContain(
      '{"$type":"Temporal.PlainDate","$value":"2026-12-01"}',
    );
    // A website is stored as its text.
    expect(JSON.stringify(stored())).not.toContain('"$type":"URL"');
  });

  it('keeps changes it never sent across a reload, and sends them from then on', async () => {
    const { server, disconnect, reconnect, names } = fakeServer();
    const { storage } = fakeStorage();
    disconnect();
    const before = await open(server, storage);
    before.join('Ana');
    await before.close();
    const after = await open(server, storage);
    expect(after.names()).toEqual(['Ana']);
    reconnect();
    await vi.waitFor(() => expect(names()).toEqual(['Ana']));
  });

  it("keeps both tabs' changes when two tabs of one device are offline", async () => {
    const { server, disconnect } = fakeServer();
    const { storage } = fakeStorage();
    disconnect();
    const [left, right] = [await open(server, storage), await open(server, storage)];
    left.join('Ana');
    right.join('Bob');
    await Promise.all([left.close(), right.close()]);
    const reopened = await open(server, storage);
    expect(reopened.names().toSorted()).toEqual(['Ana', 'Bob']);
  });

  it('still sends a change saved before a reload, though it first took the room as a whole state', async () => {
    const { server, replace, disconnect, reconnect, pagesGone, names } = fakeServer({
      wholePast: 2,
    });
    const { storage } = fakeStorage();
    // A room further ahead than the server sends change by change.
    const host = ['Ana', 'Bob', 'Cy'].reduce(
      (copy, name) => editRoom(copy, 'host', { kind: 'addPerson', person: newPerson(), name })!,
      emptyCopy(),
    );
    replace(host);
    const before = await open(server, storage);
    await vi.waitFor(() => expect(before.names()).toHaveLength(3));
    disconnect();
    before.join('Dee');
    await before.close();
    pagesGone();

    const after = await open(server, storage);
    expect(after.names()).toContain('Dee');
    reconnect();
    await vi.waitFor(() => expect(names()).toContain('Dee'));
    await vi.waitFor(() => expect(after.state().synced).toBe(true));
    expect(after.onError).not.toHaveBeenCalled();
  });

  it('sends what another tab left unsent, though both took the room as a whole state', async () => {
    const { server, replace, disconnect, reconnect, pagesGone, names } = fakeServer({
      wholePast: 2,
    });
    const { storage } = fakeStorage();
    const host = ['Ana', 'Bob', 'Cy'].reduce(
      (copy, name) => editRoom(copy, 'host', { kind: 'addPerson', person: newPerson(), name })!,
      emptyCopy(),
    );
    replace(host);
    const [left, right] = [await open(server, storage), await open(server, storage)];
    await vi.waitFor(() => expect([left.names().length, right.names().length]).toEqual([3, 3]));
    disconnect();
    left.join('Dee');
    await left.close();
    right.join('Eve');
    await right.close();
    pagesGone();
    reconnect();

    const reopened = await open(server, storage);
    await vi.waitFor(() => expect(names()).toEqual(expect.arrayContaining(['Dee', 'Eve'])));
    await vi.waitFor(() => expect(reopened.state().synced).toBe(true));
  });

  it('says so, once, when the server lacks changes it holds only as a whole state', async () => {
    const { server, replace } = fakeServer({ wholePast: 2 });
    const host = ['Ana', 'Bob', 'Cy'].reduce(
      (copy, name) => editRoom(copy, 'host', { kind: 'addPerson', person: newPerson(), name })!,
      emptyCopy(),
    );
    replace(host);
    const phone = await open(server);
    await vi.waitFor(() => expect(phone.names()).toHaveLength(3));
    // The server loses the room, as nothing honest does.
    replace(emptyCopy());
    phone.join('Dee');
    phone.join('Eve');

    await vi.waitFor(() => expect(phone.onError).toHaveBeenCalledOnce());
    expect(phone.onError).toHaveBeenCalledWith(
      new Error('The server lacks changes this phone can’t send one by one.'),
    );
    expect(phone.state().synced).toBe(false);
  });

  it('catches up from a server that dropped its log', async () => {
    const { server, replace } = fakeServer();
    const person = newPerson();
    replace(compact(editRoom(emptyCopy(), 'other', { kind: 'addPerson', person, name: 'Ana' })!));
    const phone = await open(server);
    await vi.waitFor(() => expect(phone.names()).toEqual(['Ana']));
  });

  it('takes a new id, and can still edit, once another phone has used its own', async () => {
    const { server, replace, names, copy } = fakeServer();
    const ids = ['taken', 'fresh'];
    const store = await openRoomCopy(roomId, {
      server,
      storage: fakeStorage().storage,
      newPhoneId: () => ids.shift() ?? 'none left',
      onError: vi.fn<(error: unknown) => void>(),
    });
    // Someone has used up every number a change under this phone's id could have.
    const used = { ...emptyCopy().state, version: { taken: Number.MAX_SAFE_INTEGER } };
    replace(receive(emptyCopy(), { kind: 'whole', state: used }));
    // Once the phone has heard, it has asked for its second id.
    await vi.waitFor(() => expect(ids).toStrictEqual([]));

    expect(store.edit({ kind: 'addPerson', person: newPerson(), name: 'Ana' })).toBe(true);
    await vi.waitFor(() => expect(names()).toEqual(['Ana']));
    expect(versionOf(copy())).toMatchObject({ fresh: 1 });
  });

  it('keeps its id while every change under it is its own', async () => {
    const { server, copy } = fakeServer();
    const newPhoneId = vi.fn<() => string>(() => 'mine');
    const store = await openRoomCopy(roomId, {
      server,
      storage: fakeStorage().storage,
      newPhoneId,
      onError: vi.fn<(error: unknown) => void>(),
    });
    for (const name of ['Ana', 'Bob', 'Cy']) {
      store.edit({ kind: 'addPerson', person: newPerson(), name });
    }
    await vi.waitFor(() => expect(versionOf(copy())).toStrictEqual({ mine: 3 }));
    await store.close();

    expect(newPhoneId).toHaveBeenCalledOnce();
  });

  it('leaves a copy a newer app stored as it is, and says to update', async () => {
    const newer = { ...emptyCopy(), state: { ...emptyCopy().state, format: 999 } };
    expect(loadCopy(newer)).toBeNull();
    const { storage, stored } = fakeStorage(newer);
    const phone = await open(fakeServer().server, storage);
    phone.join('Ana');
    await phone.close();
    expect(phone.state().needsUpdate).toBe(true);
    expect(stored()).toEqual(newer);
  });

  it.each([
    ['message', { messageFor: () => Promise.resolve('{"kind":"whole","state":{"format":999}}') }],
    ['version', { watchVersion: watchOnce('[]') }],
  ])('says to update when it cannot read the %s a server sends', async (_what, broken) => {
    const { server, replace } = fakeServer();
    const person = newPerson();
    replace(editRoom(emptyCopy(), 'other', { kind: 'addPerson', person, name: 'Ana' })!);
    const phone = await open({ ...server, ...broken });
    await vi.waitFor(() => expect(phone.state().needsUpdate).toBe(true));
    expect(phone.names()).toEqual([]);
  });

  it('reports a failed send, and sends that change with the next one', async () => {
    const { server, names } = fakeServer();
    const failure = new Error('The server failed.');
    const take = vi.fn(server.take).mockRejectedValueOnce(failure);
    const phone = await open({ ...server, take });
    phone.join('Ana');
    await vi.waitFor(() => expect(phone.onError).toHaveBeenCalledWith(failure));
    expect(phone.names()).toEqual(['Ana']);
    phone.join('Bob');
    await vi.waitFor(() => expect(names()).toEqual(['Ana', 'Bob']));
  });

  it('fails to open when the device cannot read its storage', async () => {
    const failure = new Error('Storage is blocked.');
    const storage = { update: () => Promise.reject(failure) };
    await expect(open(fakeServer().server, storage)).rejects.toBe(failure);
  });

  it('tells its listeners of each change until they stop listening', async () => {
    const phone = await open(fakeServer().server);
    const listener = vi.fn();
    const stop = phone.subscribe(listener);
    phone.join('Ana');
    expect(listener).toHaveBeenCalledOnce();
    stop();
    phone.join('Bob');
    expect(listener).toHaveBeenCalledOnce();
  });

  it('closes only once a slow save has finished', async () => {
    const { storage, stored } = fakeStorage();
    const slow: RoomCopyStorage = {
      update: async (room, change) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        await storage.update(room, change);
      },
    };
    const phone = await open(fakeServer().server, slow);
    phone.join('Ana');
    await phone.close();
    const saved = showRoom(loadCopy(stored())!);
    expect(saved.participants.map(({ name }) => name)).toEqual(['Ana']);
  });

  it('still sends a change made just before it closed, while another was being sent', async () => {
    const { server, disconnect, reconnect, names } = fakeServer();
    const phone = await open(server);
    disconnect();
    phone.join('Ana');
    phone.join('Bob');
    await phone.close();
    reconnect();
    await vi.waitFor(() => expect(names()).toEqual(['Ana', 'Bob']));
  });

  it('stops watching the server once closed', async () => {
    const { server, watchers } = fakeServer();
    const phone = await open(server);
    expect(watchers.size).toBe(1);
    await phone.close();
    expect(watchers.size).toBe(0);
  });
});

/** A `watchVersion` that gives one version, whatever the room. */
function watchOnce(version: string): RoomServer['watchVersion'] {
  return (onVersion) => {
    onVersion(version);
    return () => {};
  };
}
