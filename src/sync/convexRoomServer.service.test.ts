import { AsyncLocalStorage } from 'node:async_hooks';
import { type Socket, connect as dial, createServer } from 'node:net';

import { ConvexClient, ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, inject, it as test, vi } from 'vitest';

import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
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

// Most of these tests wait on real time, so each suite runs its tests at once. Vitest's shared
// `onTestFinished` can't tell tests that run at once apart, so each test's own is kept for the
// helpers it calls.
type Done = () => void | Promise<void>;
const finishing = new AsyncLocalStorage<(done: Done) => void>();

/** Runs `done` when the test that called this ends. */
function onTestFinished(done: Done): void {
  const whenFinished = finishing.getStore();
  if (whenFinished === undefined) throw new Error('Called outside a test.');
  whenFinished(done);
}

/** A test, whose helpers clean up after it with `onTestFinished`. */
function it(name: string, body: () => Promise<void>, timeout?: number): void {
  test(
    name,
    async ({ onTestFinished: whenFinished }) => finishing.run(whenFinished, body),
    timeout,
  );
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

/** What asks for passes as another browser would, with an id of its own. */
function anotherBrowser(roomId: RoomId): RoomPassDeps['askForPass'] {
  const sub = createSessionUserId(() => crypto.randomUUID());
  return async function askForPass() {
    return { status: 'issued', token: await passFor(roomId, { sub }) };
  };
}

const scheduler = {
  now: () => performance.now(),
  after(ms: number, done: () => void) {
    const id = setTimeout(done, ms);
    return () => clearTimeout(id);
  },
};

/**
 * A way to the backend whose connections can die without saying so, as a phone's do when it changes
 * networks: nothing more passes either way, and neither end is told.
 */
async function killableLink() {
  const backend = new URL(inject('convexUrl'));
  const state = { deadUpTo: 0, allDead: false, opened: 0, delayMs: 0 };
  const sockets: Socket[] = [];
  const server = createServer((near) => {
    const mine = (state.opened += 1);
    const far = dial(Number(backend.port), backend.hostname);
    sockets.push(near, far);
    function isAlive() {
      return !state.allDead && mine > state.deadUpTo;
    }
    /** Sends on what `from` sends, after the link's delay, in the order it came. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a socket is written to.
    function carry(from: Socket, to: Socket) {
      from.on('data', (data) => {
        if (state.delayMs === 0) return isAlive() && to.write(data);
        return setTimeout(() => isAlive() && !to.destroyed && to.write(data), state.delayMs);
      });
    }
    carry(near, far);
    carry(far, near);
    for (const [one, other] of [
      [near, far],
      [far, near],
    ] as const) {
      one.on('error', () => other.destroy());
      one.on('close', () => other.destroy());
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  const { port } = server.address() as { readonly port: number };
  return {
    url: `http://127.0.0.1:${String(port)}`,
    /** Kills each connection open now. One opened after works. */
    killOpen() {
      state.deadUpTo = state.opened;
    },
    /** Kills each connection open now, and each opened from now on. */
    killAll() {
      state.allDead = true;
    },
    /** Makes everything sent from now on take `ms` longer to arrive, each way. */
    slowBy(ms: number) {
      state.delayMs = ms;
    },
    /** Lets connections opened from now on work. */
    mend() {
      state.allDead = false;
      state.deadUpTo = state.opened;
    },
  };
}

type ConnectOptions = {
  readonly askForPass?: RoomPassDeps['askForPass'];
  readonly onDial?: () => void;
  readonly onSilence?: () => void;
  /** Where the backend is, when not reached directly. */
  readonly url?: string;
  /** What the page's `online` event is sent to, when Convex's client is to hear it. */
  readonly page?: EventTarget;
  /** What sets the connection's timers, when a test counts them. */
  readonly timers?: Readonly<typeof scheduler>;
  /** What sends a request as the page closes, when a test counts those. */
  readonly post?: typeof fetch;
};

/** A connection to the room. It asks `askForPass` for its passes, and calls `onDial` as it connects. */
function connect(
  roomId: RoomId,
  askForPass: RoomPassDeps['askForPass'] = async () => ({
    status: 'issued',
    token: await passFor(roomId),
  }),
  onDial = vi.fn<() => void>(),
  {
    onSilence = vi.fn<() => void>(),
    url = inject('convexUrl'),
    page,
    timers = scheduler,
    post = fetch,
  }: ConnectOptions = {},
) {
  const platform: SocketPlatform = {
    WebSocket,
    CloseEvent,
    Event,
    dispatchEvent: (event) => page?.dispatchEvent(event) ?? true,
  };
  const socket = createDroppableSocket(platform);
  const server = connectToConvex(
    { url, roomId },
    {
      askForPass,
      newAbort: () => new AbortController(),
      scheduler: timers,
      clock: now,
      // Each wait is exactly what it's set to.
      random: () => 0.5,
      onSilence,
      socket: {
        ...socket,
        onDial(listener) {
          socket.onDial(() => {
            onDial();
            listener();
          });
        },
      },
      post,
      onError: vi.fn(),
    },
  );
  // Not waited for: over a dead connection the client's close never ends.
  onTestFinished(() => {
    void server.close();
  });
  return server;
}
type Server = ReturnType<typeof connect>;

const ids = sharedRoomIds((count) => crypto.getRandomValues(new Uint8Array(count)));
const ana = ids.person();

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

describe.concurrent('connectToConvex', () => {
  it('brings phones that change a room at once to the same room', async () => {
    const roomId = newRoomId();
    const phones = await Promise.all([1, 2, 3].map(() => openPhone(roomId)));
    // A name with every kind of character JSON or Convex could mangle, and an item id Convex
    // wouldn't take as a field's name.
    const names = ['Ana', 'Zoë "Z" \\ 🍟', 'Cleo'];
    const item = itemIdSchema.parse('$frites — 2×\u0000');
    phones.forEach((phone, index) => phone.edit(join(names[index]!)));
    phones[0]!.edit({
      kind: 'seed',
      seed: receiptSeedSchema.decode({
        title: 'Trattoria',
        items: [{ id: item, name: 'Frites', en: 'Fries', eur: 0 }],
        total: 0,
        cardTipEur: 0,
        cashTipEur: 0,
        bankUsd: 0,
        roster: [],
      }),
      people: [],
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

  it('takes no change under a phone id that another browser first sent a change under', async () => {
    const roomId = newRoomId();
    const [mine, theirs] = [connect(roomId), connect(roomId, anotherBrowser(roomId))];
    const first = copyWith('a', ['Ana']);
    await mine.take(JSON.stringify(messageFor(first, {})));
    // Another browser sends the phone's next change, forged, beside one under an id of its own.
    const forged = copyWith('z', ['Zed'], copyWith('a', ['Mallory'], first));
    await theirs.take(JSON.stringify(messageFor(forged, versionOf(first))));
    expect(await sent(mine)).toEqual({ kind: 'changes', changes: [first.log[0], forged.log[2]] });

    // The phone's own next change is the one every copy gets, and tabs of one browser share an id.
    const next = copyWith('a', ['Bob'], first);
    await mine.take(JSON.stringify(messageFor(next, versionOf(first))));
    expect(await sent(theirs, { a: 1, z: 1 })).toEqual({ kind: 'changes', changes: [next.log[1]] });
  });

  it('takes nothing from a message that names over 100 phones, and doesn’t fail', async () => {
    const server = connect(newRoomId());
    function changesBy(phones: number) {
      const changes = Array.from({ length: phones }, (_, n) => ({
        at: { phone: `p${String(n)}`, seq: 1 },
        saw: {},
        writes: [{ kind: 'setValues', values: { title: n } }],
      }));
      return JSON.stringify({ kind: 'changes', changes });
    }
    // Each phone named costs a read, and 5,000 would pass Convex's limit for one function.
    await server.take(changesBy(5_000));
    expect(await sent(server)).toEqual({ kind: 'changes', changes: [] });

    await server.take(changesBy(100));
    expect(await sent(server)).toMatchObject({ kind: 'changes', changes: { length: 100 } });
  }, 30_000);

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

describe.concurrent('a phone that slept past its pass', () => {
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

describe.concurrent('a phone whose first pass is slow to come', () => {
  it('waits for it, without taking the wait for a dead connection', async () => {
    const roomId = newRoomId();
    const [onDial, onSilence] = [vi.fn<() => void>(), vi.fn<() => void>()];
    async function askForPass(): ReturnType<RoomPassDeps['askForPass']> {
      // Longer than the 3 s a connection may be silent.
      await new Promise((resolve) => setTimeout(resolve, 4_000));
      return { status: 'issued', token: await passFor(roomId) };
    }
    const server = connect(roomId, askForPass, onDial, { onSilence });

    expect(await sent(server)).toEqual(messageFor(emptyCopy(), {}));
    await server.sayHere('a', null);
    expect(onSilence).not.toHaveBeenCalled();
    expect(onDial).toHaveBeenCalledTimes(1);
  }, 20_000);

  it('counts no answer as slow for the time its pass took, so a dead connection is still noticed in 3 s', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const onSilence = vi.fn<() => void>();
    async function askForPass(): ReturnType<RoomPassDeps['askForPass']> {
      await new Promise((resolve) => setTimeout(resolve, 4_000));
      return { status: 'issued', token: await passFor(roomId) };
    }
    const server = connect(roomId, askForPass, undefined, { onSilence, url: link.url });
    // Asked 4 s before the pass came, and answered just after: the link itself is fast.
    await sent(server);
    link.killOpen();
    const killed = now();
    const said = server.sayHere('a', null);

    await vi.waitFor(() => expect(onSilence).toHaveBeenCalledTimes(1), { timeout: 12_000 });
    // Counting the 4 s as the answer's would make the wait 8 s.
    expect(now() - killed).toBeLessThan(5_000);
    await said;
  }, 30_000);
});

describe.concurrent('a connection that dies without saying so', () => {
  it('is replaced after 3 s without an answer, and what was asked is answered', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const [onDial, onSilence] = [vi.fn<() => void>(), vi.fn<() => void>()];
    const server = connect(roomId, undefined, onDial, { onSilence, url: link.url });
    await server.sayHere('a', null);
    link.killOpen();

    const asked = now();
    await server.sayHere('a', ana);
    expect(now() - asked).toBeGreaterThan(2_900);
    expect(now() - asked).toBeLessThan(5_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
    expect(onDial).toHaveBeenCalledTimes(2);
    // An answer that came in time: the next silence is counted from 3 s again.
    expect(await sent(server)).toEqual(messageFor(emptyCopy(), {}));
    expect(onSilence).toHaveBeenCalledTimes(1);
  }, 20_000);

  it('is given 10 s to open, then longer, and 3 s again once the phone says its network changed', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const onSilence = vi.fn<() => void>();
    const server = connect(roomId, undefined, undefined, { onSilence, url: link.url });
    await server.sayHere('a', null);
    link.killAll();
    const asked = now();
    const said = server.sayHere('a', ana);

    // Silent after 3 s, then after the 10 s a connection gets to open, which this one never does.
    await vi.waitFor(() => expect(onSilence).toHaveBeenCalledTimes(2), { timeout: 18_000 });
    expect(now() - asked).toBeGreaterThan(12_900);
    // It would next wait 12 s.
    server.hurry();
    const hurried = now();
    // 3 s from when the client dials again, which it does up to a second or so after the drop.
    await vi.waitFor(() => expect(onSilence).toHaveBeenCalledTimes(3), { timeout: 9_000 });
    expect(now() - hurried).toBeLessThan(9_000);
    expect(now() - hurried).toBeGreaterThan(2_900);

    link.mend();
    await said;
  }, 40_000);

  it('is not one that is only slow: it’s replaced once, then given the time its answers take', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const [onDial, onSilence] = [vi.fn<() => void>(), vi.fn<() => void>()];
    const server = connect(roomId, undefined, onDial, { onSilence, url: link.url });
    await server.sayHere('a', null);
    // Each answer now takes 3.6 s, longer than the 3 s a connection may be silent.
    link.slowBy(1_800);

    for (const person of [ana, null, ana]) await server.sayHere('a', person);
    expect(onSilence).toHaveBeenCalledTimes(1);
    expect(onDial).toHaveBeenCalledTimes(2);
  }, 40_000);

  it('is given the time it took to open, when its link is slow from the start', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const [onDial, onSilence] = [vi.fn<() => void>(), vi.fn<() => void>()];
    // 3.4 s to open, and as long again for the first answer.
    link.slowBy(1_700);
    const server = connect(roomId, undefined, onDial, { onSilence, url: link.url });

    await server.sayHere('a', null);
    await server.sayHere('a', ana);
    expect(onSilence).not.toHaveBeenCalled();
    expect(onDial).toHaveBeenCalledTimes(1);
  }, 40_000);

  it('is noticed 3 s after it opened, not the 10 s it had to open, when it dies just after', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const onSilence = vi.fn<() => void>();
    // A second to open, and another for the first answer, which never comes.
    link.slowBy(500);
    const server = connect(roomId, undefined, undefined, { onSilence, url: link.url });
    const said = server.sayHere('a', null);
    await vi.waitFor(() => expect(server.isConnected()).toBe(true), {
      interval: 20,
      timeout: 5_000,
    });
    const opened = now();
    link.killOpen();

    await vi.waitFor(() => expect(onSilence).toHaveBeenCalledTimes(1), { timeout: 6_000 });
    expect(now() - opened).toBeGreaterThan(2_900);
    await said;
  }, 30_000);

  it('is still noticed while a new pass is asked for that never comes, the old one still good', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const iat = Math.floor(now() / 1000);
    // Convex's client asks for another 10 seconds before a pass ends: here, after 5 s.
    const endsSoon = await passFor(roomId, { iat, exp: iat + 15 });
    const askForPass = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockReturnValue(new Promise(() => undefined))
      .mockResolvedValueOnce({ status: 'issued', token: endsSoon });
    const [onDial, onSilence] = [vi.fn<() => void>(), vi.fn<() => void>()];
    const server = connect(roomId, askForPass, onDial, { onSilence, url: link.url });
    await server.sayHere('a', null);
    await vi.waitFor(() => expect(askForPass).toHaveBeenCalledTimes(2), { timeout: 8_000 });
    link.killOpen();

    await server.sayHere('a', ana);
    expect(onSilence).toHaveBeenCalledTimes(1);
    expect(onDial).toHaveBeenCalledTimes(2);
  }, 30_000);

  it('leaves no timer running once closed, whatever it was waiting for', async () => {
    const [roomId, link] = [newRoomId(), await killableLink()];
    const live = new Set<object>();
    const timers = {
      now: scheduler.now,
      after(ms: number, done: () => void) {
        const timer = {};
        live.add(timer);
        const cancel = scheduler.after(ms, () => {
          live.delete(timer);
          done();
        });
        return () => {
          live.delete(timer);
          cancel();
        };
      },
    };
    // Waiting to ask again for a pass.
    const refused = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const withoutPass = connect(roomId, refused, undefined, { timers });
    await vi.waitFor(() => expect(refused).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(live.size).toBe(1));
    void withoutPass.close();
    expect(live.size).toBe(0);

    // Waiting for an answer on a dead connection.
    const server = connect(roomId, undefined, undefined, { timers, url: link.url });
    await server.sayHere('a', null);
    link.killAll();
    void server.sayHere('a', ana).catch(() => undefined);
    expect(live.size).toBe(1);
    void server.close();
    expect(live.size).toBe(0);
  });
});

describe.concurrent("who's in a room", () => {
  type Listed = Omit<Here, 'mine' | 'away'> & { readonly mine?: true; readonly away?: true };

  /**
   * The room's list as `phone` is given it, each time it changes, read with Convex's own client
   * and a pass of `sub`'s, not through the module under test. A row that isn't the phone's own is
   * given without `mine`, and one that isn't away without `away`, to keep what tests expect short.
   */
  function watch(roomId: RoomId, phone = 'watching', sub: string = userId) {
    const lists: (readonly Listed[])[] = [];
    const client = new ConvexClient(inject('convexUrl'), { webSocketConstructor: WebSocket });
    client.setAuth(async () => passFor(roomId, { sub }));
    client.onUpdate(
      makeFunctionReference<
        'query',
        { readonly roomId: RoomId; readonly phone: string },
        readonly Here[]
      >('here:list'),
      { roomId, phone },
      (here) =>
        lists.push(
          here.map(({ mine, away, ...row }) => ({
            ...row,
            ...(mine ? { mine: true as const } : {}),
            ...(away ? { away: true as const } : {}),
          })),
        ),
    );
    onTestFinished(() => {
      void client.close();
    });
    return lists;
  }

  it('lists each phone once, as who it last said, until it leaves', async () => {
    const roomId = newRoomId();
    const server = connect(roomId);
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

  it('gives the module what the server lists, with the asking phone marked as its own', async () => {
    const roomId = newRoomId();
    const server = connect(roomId);
    const seen: (readonly Here[])[] = [];
    onTestFinished(server.watchHere('b', (here) => seen.push(here), vi.fn()));
    await server.sayHere('a', ana);
    await server.sayHere('b', null);

    await vi.waitFor(() =>
      expect(seen.at(-1)).toEqual([
        { phone: 'b', person: null, mine: true, away: false },
        { phone: 'a', person: ana, mine: false, away: false },
      ]),
    );
  });

  it('lists a phone as away once it says so, until it says it’s here again', async () => {
    const roomId = newRoomId();
    const [server, theirs] = [connect(roomId), connect(roomId, anotherBrowser(roomId))];
    const lists = watch(roomId);
    await server.sayHere('a', ana);
    await server.sayAway('a');
    await vi.waitFor(() => expect(lists.at(-1)).toEqual([{ phone: 'a', person: ana, away: true }]));

    // Another holder can't mark it, and one with no such phone changes nothing.
    await server.sayHere('a', ana);
    await theirs.sayAway('a');
    await server.sayAway('never here');
    await server.sayHere('b', null);
    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([
        { phone: 'a', person: ana },
        { phone: 'b', person: null },
      ]),
    );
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

  it('keeps a holder’s phone apart from another holder’s under the same id', async () => {
    const roomId = newRoomId();
    const theirPass = anotherBrowser(roomId);
    const [mine, theirs] = [connect(roomId), connect(roomId, theirPass)];
    const lists = watch(roomId, 'a');
    await mine.sayHere('a', null);
    // The other holder says the same phone id is here, as someone else, and then leaves it.
    await theirs.sayHere('a', ana);
    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([
        { phone: 'a', person: null, mine: true },
        // Another holder's phone, whose id the list keeps to itself.
        { phone: null, person: ana },
      ]),
    );
    await theirs.leave('a');

    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([{ phone: 'a', person: null, mine: true }]),
    );
  });

  it('gives a phone’s id only to the holder whose phone it is', async () => {
    const roomId = newRoomId();
    const theirId = createSessionUserId(() => crypto.randomUUID());
    const theirs = connect(roomId, async () => ({
      status: 'issued',
      token: await passFor(roomId, { sub: theirId }),
    }));
    const [mine, seenByThem] = [connect(roomId), watch(roomId, 'watching', theirId)];
    const seenByMe = watch(roomId);
    await mine.sayHere('my phone', ana);
    await mine.sayHere('my other tab', ana);
    await theirs.sayHere('their phone', null);

    // Someone who learned another's id could try to write as it.
    await vi.waitFor(() =>
      expect(
        seenByThem
          .at(-1)
          ?.map(({ phone }) => phone)
          .toSorted(),
      ).toEqual([null, null, 'their phone']),
    );
    await vi.waitFor(() =>
      expect(
        seenByMe
          .at(-1)
          ?.map(({ phone }) => phone)
          .toSorted(),
      ).toEqual(['my other tab', 'my phone', null]),
    );
  });

  it('lets a phone back under its id after it left, though another holder took the id meanwhile', async () => {
    const roomId = newRoomId();
    const [mine, theirs] = [connect(roomId), connect(roomId, anotherBrowser(roomId))];
    const lists = watch(roomId, 'a');
    await mine.sayHere('a', null);
    await mine.leave('a');
    await theirs.sayHere('a', ana);

    await mine.sayHere('a', null);
    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([
        { phone: 'a', person: null, mine: true },
        // Another holder's phone, whose id the list keeps to itself.
        { phone: null, person: ana },
      ]),
    );
  });

  it('lists at most 8 phones for one holder, not counting any that have gone quiet', async () => {
    const roomId = newRoomId();
    const server = connect(roomId);
    for (let phone = 0; phone < 8; phone++) await server.sayHere(`p${String(phone)}`, null);
    const quietSince = now();

    await expect(server.sayHere('p8', null)).rejects.toThrow(/at most 8 phones in a room/);
    await server.sayHere('p7', ana);
    await server.leave('p0');
    await server.sayHere('p8', null);
    await expect(server.sayHere('p9', null)).rejects.toThrow(/at most 8 phones in a room/);

    // Alone in the room, with nobody else to take its quiet phones off.
    await vi.waitFor(() => expect(now() - quietSince).toBeGreaterThan(26_000), { timeout: 32_000 });
    await server.sayHere('p9', null);
    // Every other phone of its own had gone quiet too, and was taken off as this one spoke.
    const lists = watch(roomId, 'p9');
    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([{ phone: 'p9', person: null, mine: true }]),
    );
  }, 40_000);

  it('always lists a phone to itself, first, however many others are in the room', async () => {
    const roomId = newRoomId();
    // 104 phones, from 13 holders.
    await Promise.all(
      Array.from({ length: 13 }, async (_, browser) => {
        const server = connect(roomId, anotherBrowser(roomId));
        for (let phone = 0; phone < 8; phone++) {
          await server.sayHere(`b${String(browser).padStart(2, '0')}-${String(phone)}`, null);
        }
      }),
    );
    const lists = watch(roomId, 'zz');
    await connect(roomId).sayHere('zz', ana);

    await vi.waitFor(() =>
      expect(lists.at(-1)?.[0]).toEqual({ phone: 'zz', person: ana, mine: true }),
    );
    expect(lists.at(-1)?.length).toBeGreaterThanOrEqual(100);
    expect(lists.at(-1)?.length).toBeLessThanOrEqual(101);
    expect(lists.at(-1)?.filter(({ mine }) => mine)).toHaveLength(1);
  }, 30_000);

  it('puts no more than 200 phones on a room’s list, and still lets those on it speak', async () => {
    const roomId = newRoomId();
    const servers = await Promise.all(
      Array.from({ length: 25 }, async () => {
        const server = connect(roomId, anotherBrowser(roomId));
        for (let phone = 0; phone < 8; phone++) await server.sayHere(`p${String(phone)}`, null);
        return server;
      }),
    );

    await expect(connect(roomId).sayHere('one more', null)).rejects.toThrow(/at most 200 phones/);
    await servers[0]?.sayHere('p0', ana);
  }, 60_000);

  it('says so when the server refuses to take a phone off', async () => {
    const roomId = newRoomId();
    const server = connect(roomId, async () => ({
      status: 'issued',
      // A pass that ended a minute ago.
      token: await passFor(roomId, { exp: Math.floor(now() / 1000) - 60 }),
    }));
    await vi.waitFor(() => expect(server.leave('a')).rejects.toThrow(/didn't take the phone off/));
  });

  it('says nothing for a phone that leaves before it has a pass', async () => {
    const post = vi.fn<typeof fetch>();
    const server = connect(newRoomId(), () => new Promise(() => undefined), undefined, { post });
    await server.leave('a');
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses an id too long to be one', async () => {
    const server = connect(newRoomId());
    await server.sayHere('p'.repeat(64), 'q'.repeat(64));
    await expect(server.sayHere('p'.repeat(65), null)).rejects.toThrow(/at most 64 characters/);
    await expect(server.sayHere('p', 'q'.repeat(65))).rejects.toThrow(/at most 64 characters/);
  });

  /** Runs the function Convex runs each hour, as only the deployment's admin may. */
  async function sweep() {
    const answer = await fetch(`${inject('convexUrl')}/api/mutation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Convex ${inject('convexAdminKey')}`,
      },
      body: JSON.stringify({ path: 'here:sweep', args: {}, format: 'json' }),
    });
    expect(await answer.json()).toMatchObject({ status: 'success' });
  }

  it('takes a phone off once it has been quiet for 25 s, when another speaks, but not one that’s away', async () => {
    const [roomId, emptyId] = [newRoomId(), newRoomId()];
    const [server, other] = [connect(roomId), connect(emptyId)];
    const [lists, emptied] = [watch(roomId), watch(emptyId)];
    await server.sayHere('quiet', null);
    await server.sayHere('away', null);
    await server.sayAway('away');
    await other.sayHere('last out', null);
    const quietSince = now();
    await vi.waitFor(() => expect(now() - quietSince).toBeGreaterThan(12_000), { timeout: 15_000 });
    await server.sayHere('here', null);
    await vi.waitFor(() => expect(lists.at(-1)).toHaveLength(3));
    // Nobody is left to speak in the other room, and the hourly sweep takes nothing off early.
    await sweep();
    await vi.waitFor(() => expect(now() - quietSince).toBeGreaterThan(25_500), { timeout: 15_000 });
    expect(emptied.at(-1)).toHaveLength(1);
    await server.sayHere('here', null);
    await vi.waitFor(() =>
      expect(lists.at(-1)).toEqual([
        { phone: 'away', person: null, away: true },
        { phone: 'here', person: null },
      ]),
    );

    // The sweep takes off the last phone of a room nobody speaks in.
    await sweep();
    await vi.waitFor(() => expect(emptied.at(-1)).toEqual([]));
    expect(lists.at(-1)).toHaveLength(2);
  }, 40_000);

  it('refuses a call of the hourly sweep from a phone', async () => {
    const client = new ConvexHttpClient(inject('convexUrl'));
    client.setAuth(await passFor(newRoomId()));
    await expect(
      client.mutation(makeFunctionReference<'mutation'>('here:sweep'), {}),
    ).rejects.toThrow();
  });
});

describe.concurrent("a room's functions on Convex", () => {
  const roomId = newRoomId();
  const queries = {
    'rooms:version': {},
    'rooms:message': { theirs: '{}' },
    'here:list': { phone: 'a' },
  };
  const mutations = {
    'rooms:take': { message: '{}' },
    'here:say': { phone: 'a', person: null },
    'here:away': { phone: 'a' },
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
  test.each<readonly [string, () => Promise<string | null>]>([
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

// Each of these replaces the global `window`, which Convex's client reads and every connection
// would then hear. So they run after the rest, one at a time.
describe('a connection on a page with a window', () => {
  it('connects again with no pass only once it has one', async () => {
    const roomId = newRoomId();
    const { promise: issued, resolve: issue } = Promise.withResolvers<null>();
    async function askForPass(): ReturnType<RoomPassDeps['askForPass']> {
      await issued;
      return { status: 'issued', token: await passFor(roomId) };
    }
    const page = new EventTarget();
    // oxlint-disable-next-line no-restricted-properties -- Convex's client reads the global `window`, and takes no fake.
    vi.stubGlobal('window', page);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const onDial = vi.fn<() => void>();
    const server = connect(roomId, askForPass, onDial, { page });
    const answer = sent(server);
    // As a phone does that wakes, or changes networks, before its first pass has come.
    await new Promise((resolve) => setTimeout(resolve, 300));
    server.drop();
    await new Promise((resolve) => setTimeout(resolve, 300));
    issue(null);

    expect(await answer).toEqual(messageFor(emptyCopy(), {}));
    await server.sayHere('a', null);
  }, 20_000);

  it('is replaced at once when dropped, however often, as Convex’s client hears the page is online', async () => {
    const [roomId, link, page] = [newRoomId(), await killableLink(), new EventTarget()];
    // oxlint-disable-next-line no-restricted-properties -- Convex's client reads the global `window`, and takes no fake.
    vi.stubGlobal('window', page);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const onDial = vi.fn<() => void>();
    const server = connect(roomId, undefined, onDial, { url: link.url, page });
    await server.sayHere('a', null);
    link.killAll();
    void server.sayHere('a', ana).catch(() => undefined);

    const began = now();
    for (let dropped = 1; dropped <= 6; dropped++) {
      server.drop();
      await vi.waitFor(() => expect(onDial).toHaveBeenCalledTimes(dropped + 1), { interval: 5 });
    }
    // Left to itself the client waits about 0.1 s, then 0.2 s, and so on: over 3 s in all.
    expect(now() - began).toBeLessThan(1_000);
  }, 20_000);

  it('never asks a person leaving the page whether to, though a request waits', async () => {
    const [roomId, link, page] = [newRoomId(), await killableLink(), new EventTarget()];
    // oxlint-disable-next-line no-restricted-properties -- Convex's client reads the global `window`, and takes no fake.
    vi.stubGlobal('window', page);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const server = connect(roomId, undefined, undefined, { url: link.url, page });
    await server.sayHere('a', null);
    link.killAll();
    void server.sayHere('a', ana).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 100));

    const leaving = new Event('beforeunload', { cancelable: true });
    page.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
  });
});
