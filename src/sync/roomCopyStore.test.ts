import { describe, expect, it, vi } from 'vitest';

import { zeroAmount } from '@/domain/money/amount';
import { createParticipantId, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { createRoomId } from '@/domain/room/roomId';
import { editRoom, showRoom } from '@/domain/room/sharedRoom';
import {
  type SharedCopy,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  receive,
  versionOf,
} from '@/utils/sharedDocument';

import { type RoomCopyStorage, type RoomServer, openRoomCopy } from './roomCopyStore';

const roomId = createRoomId(() => crypto.randomUUID());
function newPerson() {
  return createParticipantId(() => crypto.randomUUID());
}
const fries = itemIdSchema.parse('fries');

/** A server that holds one room, as convex/rooms.ts does, and can be cut off from every phone. */
function fakeServer() {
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
    watchVersion(_roomId, onVersion) {
      function watcher() {
        onVersion(JSON.stringify(versionOf(copy)));
      }
      watchers.add(watcher);
      if (online) watcher();
      return () => watchers.delete(watcher);
    },
    async messageFor(_roomId, theirs) {
      await connected();
      return JSON.stringify(messageFor(copy, JSON.parse(theirs)));
    },
    async take(_roomId, message) {
      await connected();
      copy = receive(copy, JSON.parse(message));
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
      kind: 'addItem',
      item: fries,
      fields: { name: 'Frites', en: 'Fries', eur: zeroAmount },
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

  it('catches up from a server that dropped its log', async () => {
    const { server, replace } = fakeServer();
    const person = newPerson();
    replace(compact(editRoom(emptyCopy(), 'other', { kind: 'addPerson', person, name: 'Ana' })!));
    const phone = await open(server);
    await vi.waitFor(() => expect(phone.names()).toEqual(['Ana']));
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
  return (_roomId, onVersion) => {
    onVersion(version);
    return () => {};
  };
}
