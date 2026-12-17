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

import { connectToConvex } from './convexRoomServer';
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

/** The browser's drops a silent connection, which nothing here does. */
const socket = { SocketClass: WebSocket, onDial: () => undefined, drop: () => undefined };

/** A connection to the room, which asks `askForPass` for its passes. */
function connect(
  roomId: RoomId,
  askForPass: RoomPassDeps['askForPass'] = async () => ({
    status: 'issued',
    token: await passFor(roomId),
  }),
) {
  const server = connectToConvex(
    { url: inject('convexUrl'), roomId },
    {
      askForPass,
      scheduler,
      clock: now,
      onSilence: vi.fn(),
      socket,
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

  it('takes a whole room over changes it held, and sends it whole from then on', async () => {
    const server = connect(newRoomId());
    const first = copyWith('a', ['Ana']);
    await server.take(JSON.stringify(messageFor(first, {})));
    const whole = compact(copyWith('a', ['Bob'], first));
    await server.take(JSON.stringify(messageFor(whole, {})));
    const later = copyWith('b', ['Cleo'], whole);
    await server.take(JSON.stringify(messageFor(later, versionOf(whole))));
    expect(await sent(server)).toEqual({ kind: 'whole', state: later.state });
    expect(await sent(server, versionOf(whole))).toEqual({
      kind: 'changes',
      changes: later.log,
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

  // A phone that slept past its pass's end can't be tested here: Node's WebSocket loses the message
  // that says so, which browsers get. convex/README.meta.md says how that was checked.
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

describe("a room's functions on Convex", () => {
  const roomId = newRoomId();
  const calls = { 'rooms:version': {}, 'rooms:message': { theirs: '{}' } };

  /** Calls each of the room's functions as any program can, with `pass` or none. */
  function callEach(pass: string | null) {
    const client = new ConvexHttpClient(inject('convexUrl'));
    if (pass !== null) client.setAuth(pass);
    const queries = Object.entries(calls).map(([name, args]) =>
      client.query(makeFunctionReference<'query'>(name), { roomId, ...args }),
    );
    const take = makeFunctionReference<'mutation'>('rooms:take');
    return Promise.allSettled([...queries, client.mutation(take, { roomId, message: '{}' })]);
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
    expect(answers.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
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
    expect(answers.map(({ status }) => status)).toEqual(['rejected', 'rejected', 'rejected']);
  });
});
