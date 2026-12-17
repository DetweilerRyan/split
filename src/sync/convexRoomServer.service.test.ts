import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, inject, it, onTestFinished, vi } from 'vitest';

import { zeroAmount } from '@/domain/money/amount';
import { itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { roomPassClaims } from '@/domain/room/roomPass';
import { type RoomEdit, editRoom, showRoom } from '@/domain/room/sharedRoom';
import { sharedRoomIds } from '@/domain/room/sharedRoomIds';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import {
  type SharedCopy,
  type Version,
  compact,
  emptyCopy,
  messageFor,
  receive,
  versionOf,
} from '@/utils/sharedDocument';
import { es256PrivateKeySchema, signJwt } from '@/utils/signJwt';

import { type Here, connectToConvex } from './convexRoomServer';
import { type SocketPlatform, createDroppableSocket } from './droppableSocket';
import { type RoomCopyStorage, openRoomCopy } from './roomCopyStore';
import type { RoomPassDeps } from './roomPassKeeper';

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

const userId = createSessionUserId(() => crypto.randomUUID());

/** The key the backend's passes are signed with. */
function signingKey() {
  return es256PrivateKeySchema.parse(JSON.parse(inject('roomPassPrivateKey')));
}

/** A pass for the room as the app's server signs it, or one that differs by `changes`. */
async function passFor(roomId: RoomId, changes: Readonly<Record<string, string | number>> = {}) {
  const key = signingKey();
  return signJwt({ ...roomPassClaims(roomId, userId, now()), ...changes }, key, crypto.subtle);
}

const scheduler = {
  after(ms: number, done: () => void) {
    const id = setTimeout(done, ms);
    return () => clearTimeout(id);
  },
};

/** A connection to the room. It asks `askForPass` for its passes, and calls `onDial` as it connects. */
function connect(
  roomId: RoomId,
  askForPass: RoomPassDeps['askForPass'] = async () => ({
    status: 'issued',
    token: await passFor(roomId),
  }),
  onDial = vi.fn<() => void>(),
) {
  const platform: SocketPlatform = { WebSocket, CloseEvent, Event, dispatchEvent: () => true };
  const socket = createDroppableSocket(platform);
  const server = connectToConvex(
    { url: inject('convexUrl'), roomId },
    {
      askForPass,
      scheduler,
      clock: now,
      onSilence: vi.fn(),
      socket: {
        ...socket,
        onDial(listener) {
          socket.onDial(() => {
            onDial();
            listener();
          });
        },
      },
      post: fetch,
      onError: vi.fn(),
    },
  );
  onTestFinished(() => server.close());
  return server;
}
type Server = ReturnType<typeof connect>;

const ids = sharedRoomIds((count) => crypto.getRandomValues(new Uint8Array(count)));

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function join(name: string): RoomEdit {
  return { kind: 'addPerson', person: ids.person(), name };
}

function copyWith(phone: string, names: readonly string[], start = emptyCopy()): SharedCopy {
  return names.reduce((copy, name) => editRoom(copy, phone, join(name))!, start);
}

/** Everything the server sends a copy at version `theirs`. */
async function sent(server: Server, theirs: Version = {}) {
  const message: unknown = JSON.parse(await server.messageFor(JSON.stringify(theirs)));
  return message;
}

/** A phone with a connection and a storage of its own. */
async function openPhone(roomId: RoomId) {
  let stored: unknown;
  const storage: RoomCopyStorage = {
    update: async (_roomId, change) => {
      stored = change(stored) ?? stored;
      return Promise.resolve();
    },
  };
  const onError = vi.fn<(error: unknown) => void>();
  const store = await openRoomCopy(roomId, {
    server: connect(roomId),
    storage,
    newPhoneId: ids.phone,
    onError,
  });
  onTestFinished(async () => {
    await store.close();
    expect(onError).not.toHaveBeenCalled();
  });
  return store;
}

describe('connectToConvex', () => {
  it('brings phones that change a room at once to the same room', async () => {
    const roomId = newRoomId();
    const phones = await Promise.all([1, 2, 3].map(() => openPhone(roomId)));
    // A name with every kind of character JSON or Convex could mangle, and an item id Convex
    // wouldn't take as a field's name.
    const names = ['Ana', 'Zoë "Z" \\ 🍟', 'Cleo'];
    const item = itemIdSchema.parse('$frites — 2×\u0000');
    phones.forEach((phone, index) => phone.edit(join(names[index]!)));
    phones[0]!.edit({
      kind: 'addItem',
      item,
      fields: { name: 'Frites', en: 'Fries', eur: zeroAmount },
    });
    await vi.waitFor(
      () => {
        const states = phones.map((phone) => phone.state());
        expect(states.map(({ synced }) => synced)).toEqual([true, true, true]);
        expect(states[0]!.room.participants.map(({ name }) => name).toSorted()).toEqual(
          names.toSorted(),
        );
        expect(states[0]!.room.items.map(({ id }) => id)).toEqual([item]);
        expect(states[1]).toEqual(states[0]);
        expect(states[2]).toEqual(states[0]);
      },
      { timeout: 5_000 },
    );
  });

  it('keeps each room apart', async () => {
    const [server, other] = [connect(newRoomId()), connect(newRoomId())];
    await server.take(JSON.stringify(messageFor(copyWith('a', ['Ana']), {})));
    expect(await sent(other)).toEqual({ kind: 'changes', changes: [] });
  });

  it('sends only the changes a copy lacks, however often it was sent them', async () => {
    const server = connect(newRoomId());
    const copy = copyWith('b', ['Cleo'], copyWith('a', ['Ana', 'Bob']));
    const message = JSON.stringify(messageFor(copy, {}));
    await Promise.all([server.take(message), server.take(message)]);
    expect(await sent(server)).toEqual(messageFor(copy, {}));
    expect(await sent(server, { a: 1, b: 1 })).toEqual({
      kind: 'changes',
      changes: [copy.log[1]],
    });
  });

  it('takes no whole state from a phone, and still takes its changes one by one', async () => {
    const server = connect(newRoomId());
    const first = copyWith('a', ['Ana']);
    await server.take(JSON.stringify(messageFor(first, {})));
    // A whole state can't be checked against the changes it counts, so only the server sends one.
    const whole = compact(copyWith('a', ['Bob'], first));
    await server.take(JSON.stringify(messageFor(whole, {})));
    expect(await sent(server)).toEqual({ kind: 'changes', changes: first.log });

    const later = copyWith('b', ['Cleo'], first);
    await server.take(JSON.stringify(messageFor(later, versionOf(first))));
    expect(await sent(server, versionOf(first))).toEqual({
      kind: 'changes',
      changes: later.log.slice(first.log.length),
    });
  });

  it('sends a copy more than 500 changes behind the whole room', async () => {
    const server = connect(newRoomId());
    const person = ids.person();
    let copy = editRoom(emptyCopy(), 'a', { kind: 'addPerson', person, name: 'Ana' })!;
    for (let made = 1; made < 501; made++) {
      copy = editRoom(copy, 'a', { kind: 'renamePerson', person, name: `Ana ${String(made)}` })!;
    }
    await server.take(JSON.stringify(messageFor(copy, {})));
    expect(await sent(server)).toEqual({ kind: 'whole', state: copy.state });
    expect(await sent(server, { a: 1 })).toEqual({
      kind: 'changes',
      changes: copy.log.slice(1),
    });
  });

  it('takes nothing from a message it cannot read, and keeps the room', async () => {
    const server = connect(newRoomId());
    const copy = copyWith('a', ['Ana']);
    await server.take(JSON.stringify(messageFor(copy, {})));
    for (const broken of ['', '{"kind":', 'null', '{"kind":"whole","state":{"format":999}}']) {
      await server.take(broken);
    }
    const held = receive(emptyCopy(), await sent(server));
    expect(showRoom(held)).toEqual(showRoom(copy));
  });

  it("refuses a room id that isn't one", async () => {
    const notARoom = 'lunch' as RoomId;
    await expect(connect(notARoom).take('{}')).rejects.toThrow(/"lunch" isn't a room's id\./);
  });

  it('gets a new pass before its own ends, and carries on', async () => {
    const roomId = newRoomId();
    const iat = Math.floor(now() / 1000);
    // Convex's client asks for another 10 seconds before a pass ends.
    const endsSoon = await passFor(roomId, { iat, exp: iat + 12 });
    const later = await passFor(roomId);
    const askForPass = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockResolvedValue({ status: 'issued', token: later })
      .mockResolvedValueOnce({ status: 'issued', token: endsSoon });
    const server = connect(roomId, askForPass);
    const copy = copyWith('a', ['Ana']);
    await server.take(JSON.stringify(messageFor(copy, {})));
    expect(askForPass).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(askForPass).toHaveBeenCalledTimes(2), { timeout: 4_000 });
    expect(await sent(server)).toEqual(messageFor(copy, {}));
  });
});

describe('a phone that slept past its pass', () => {
  it('waits for a new pass before it connects again, then carries on', async () => {
    const roomId = newRoomId();
    const iat = Math.floor(now() / 1000);
    const endsSoon = await passFor(roomId, { iat, exp: iat + 4 });
    const { promise: awake, resolve: wake } = Promise.withResolvers<null>();
    const askForPass = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockImplementation(async () => {
        await awake;
        return { status: 'issued', token: await passFor(roomId) };
      })
      .mockResolvedValueOnce({ status: 'issued', token: endsSoon });
    const onDial = vi.fn<() => void>();
    const server = connect(roomId, askForPass, onDial);
    const copy = copyWith('a', ['Ana']);
    await server.take(JSON.stringify(messageFor(copy, {})));

    await vi.waitFor(() => expect(now() / 1000).toBeGreaterThan(iat + 6), { timeout: 8_000 });
    server.drop();
    const answer = sent(server);
    // Long enough for the server to hang up on the old pass, were it sent, and the client to retry.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    wake(null);
    expect(await answer).toEqual(messageFor(copy, {}));
    expect(onDial).toHaveBeenCalledTimes(2);
  }, 20_000);
});

describe("who's in a room", () => {
  /** The room's list as a phone with a connection of its own sees it, each time it changes. */
  function watch(roomId: RoomId) {
    const lists: (readonly Here[])[] = [];
    onTestFinished(connect(roomId).watchHere((here) => lists.push(here), vi.fn()));
    return lists;
  }

  it('lists each phone once, as who it last said, until it leaves', async () => {
    const roomId = newRoomId();
    const [server, ana] = [connect(roomId), ids.person()];
    const lists = watch(roomId);
    await server.sayHere('a', null);
    await server.sayHere('b', null);
    await server.sayHere('a', ana);
    const both = [
      { phone: 'a', person: ana },
      { phone: 'b', person: null },
    ];
    await vi.waitFor(() => expect(lists.at(-1)).toEqual(both));

    // Nothing is sent to the others when a phone only says so again.
    const before = lists.length;
    await server.sayHere('a', ana);
    await server.leave('a');
    await vi.waitFor(() => expect(lists.at(-1)).toEqual([both[1]]));
    expect(lists).toHaveLength(before + 1);
  });

  it('keeps each room’s list apart, and takes a phone off only its own', async () => {
    const [roomId, otherId] = [newRoomId(), newRoomId()];
    const [server, other] = [connect(roomId), connect(otherId)];
    const lists = watch(roomId);
    await server.sayHere('a', null);
    await other.sayHere('b', null);
    await other.leave('a');
    await server.sayHere('c', null);
    await vi.waitFor(() => expect(lists.at(-1)?.map(({ phone }) => phone)).toEqual(['a', 'c']));
  });

  it('says nothing for a phone that leaves before it has a pass', async () => {
    const server = connect(newRoomId(), () => new Promise(() => undefined));
    await expect(server.leave('a')).resolves.toBeUndefined();
  });

  it('refuses an id too long to be one', async () => {
    const server = connect(newRoomId());
    await server.sayHere('p'.repeat(64), 'q'.repeat(64));
    await expect(server.sayHere('p'.repeat(65), null)).rejects.toThrow(/at most 64 characters/);
    await expect(server.sayHere('p', 'q'.repeat(65))).rejects.toThrow(/at most 64 characters/);
  });

  it('takes a phone off once it has been quiet for 18 s, when another speaks', async () => {
    const roomId = newRoomId();
    const server = connect(roomId);
    const lists = watch(roomId);
    await server.sayHere('quiet', null);
    const quietSince = now();
    await vi.waitFor(() => expect(now() - quietSince).toBeGreaterThan(9_000), { timeout: 12_000 });
    await server.sayHere('here', null);
    await vi.waitFor(() => expect(lists.at(-1)).toHaveLength(2));
    await vi.waitFor(() => expect(now() - quietSince).toBeGreaterThan(18_500), { timeout: 12_000 });
    await server.sayHere('here', null);
    await vi.waitFor(() => expect(lists.at(-1)).toEqual([{ phone: 'here', person: null }]));
  }, 30_000);
});

describe("a room's functions on Convex", () => {
  const roomId = newRoomId();
  const queries = { 'rooms:version': {}, 'rooms:message': { theirs: '{}' }, 'here:list': {} };
  const mutations = {
    'rooms:take': { message: '{}' },
    'here:say': { phone: 'a', person: null },
    'here:leave': { phone: 'a' },
  };
  const every = Object.keys({ ...queries, ...mutations });

  /** Calls each of the room's functions as any program can, with `pass` or none. */
  function callEach(pass: string | null) {
    const client = new ConvexHttpClient(inject('convexUrl'));
    if (pass !== null) client.setAuth(pass);
    return Promise.allSettled([
      ...Object.entries(queries).map(([name, args]) =>
        client.query(makeFunctionReference<'query'>(name), { roomId, ...args }),
      ),
      ...Object.entries(mutations).map(([name, args]) =>
        client.mutation(makeFunctionReference<'mutation'>(name), { roomId, ...args }),
      ),
    ]);
  }

  /** A pass for the room that another key signed, under the real key's name. */
  async function forgedPass() {
    const { kid } = signingKey();
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ]);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const key = es256PrivateKeySchema.parse({ ...jwk, kid });
    return signJwt(roomPassClaims(roomId, userId, now()), key, crypto.subtle);
  }

  it('answer a phone with a pass for the room', async () => {
    const answers = await callEach(await passFor(roomId));
    expect(answers.map(({ status }) => status)).toEqual(every.map(() => 'fulfilled'));
  });

  const anHourAgo = Math.floor(now() / 1000) - 3600;
  it.each<readonly [string, () => Promise<string | null>]>([
    ['no pass', async () => Promise.resolve(null)],
    ['a pass for another room', async () => passFor(newRoomId())],
    ['a pass another key signed', forgedPass],
    ['an expired pass', async () => passFor(roomId, { iat: anHourAgo - 3600, exp: anHourAgo })],
    ['a pass for another service', async () => passFor(roomId, { aud: 'another-service' })],
    ['a pass from another issuer', async () => passFor(roomId, { iss: 'https://other.invalid' })],
  ])('each refuse a phone with %s', async (_what, makePass) => {
    const answers = await callEach(await makePass());
    expect(answers.map(({ status }) => status)).toEqual(every.map(() => 'rejected'));
  });
});
