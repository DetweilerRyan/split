// @vitest-environment edge-runtime
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';

import { type RoomId, createRoomId } from '@/domain/room/roomId';

import { testBackend } from './schema.testing';

type Listed = {
  readonly phone: string | null;
  readonly person: string | null;
  readonly mine: boolean;
  readonly away: boolean;
};
type Phone = { readonly roomId: string; readonly phone: string };

const say = makeFunctionReference<'mutation', Phone & { readonly person: string | null }, null>(
  'here:say',
);
const away = makeFunctionReference<'mutation', Phone, null>('here:away');
const leave = makeFunctionReference<'mutation', Phone, null>('here:leave');
const list = makeFunctionReference<'query', Phone, readonly Listed[]>('here:list');
const sweep = makeFunctionReference<'mutation', Readonly<Record<string, never>>, null>(
  'here:sweep',
);

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

/** A row of the list without what it doesn't say: `mine` and `away` only when true. */
function row({ mine, away: isAway, ...rest }: Listed) {
  return { ...rest, ...(mine ? { mine: true } : {}), ...(isAway ? { away: true } : {}) };
}

/** A backend, and how a browser with a pass for a room calls it. */
function backendWith() {
  const backend = testBackend();
  /** A browser's calls to `roomId`. Each call of `browser` is another browser, with its own pass. */
  function browser(roomId: RoomId) {
    const server = backend.as(roomId);
    return {
      say: async (phone: string, person: string | null = null) =>
        server.mutation(say, { roomId, phone, person }),
      away: async (phone: string) => server.mutation(away, { roomId, phone }),
      leave: async (phone: string) => server.mutation(leave, { roomId, phone }),
      /** The room's list as `phone` is given it. */
      list: async (phone = 'nobody’s') => (await server.query(list, { roomId, phone })).map(row),
    };
  }
  return { ...backend, browser, sweep: async () => backend.asNobody.mutation(sweep, {}) };
}

describe("who's in a room", () => {
  it('lists each phone once, as who it last said, until it leaves', async () => {
    const mine = backendWith().browser(newRoomId());
    await mine.say('a');
    await mine.say('b');
    await mine.say('a', 'ana');
    expect(await mine.list()).toEqual([
      { phone: 'a', person: 'ana' },
      { phone: 'b', person: null },
    ]);

    await mine.leave('a');
    expect(await mine.list()).toEqual([{ phone: 'b', person: null }]);
  });

  it('marks the asking phone as its own, and lists it first', async () => {
    const mine = backendWith().browser(newRoomId());
    await mine.say('a', 'ana');
    await mine.say('b');

    expect(await mine.list('b')).toEqual([
      { phone: 'b', person: null, mine: true },
      { phone: 'a', person: 'ana' },
    ]);
  });

  it('lists a phone as away once it says so, until it says it’s here again', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('a', 'ana');
    await mine.away('a');
    expect(await mine.list()).toEqual([{ phone: 'a', person: 'ana', away: true }]);

    await mine.say('a', 'ana');
    // Another holder can't mark it, and one with no such phone changes nothing.
    await theirs.away('a');
    await mine.away('never here');
    expect(await mine.list()).toEqual([{ phone: 'a', person: 'ana' }]);
  });

  it('keeps each room’s list apart, and takes a phone off only its own', async () => {
    const backend = testBackend();
    const [roomId, otherId] = [newRoomId(), newRoomId()];
    // One browser, with a pass for each room.
    const holder = backend.as(roomId);
    const elsewhere = backend.as(otherId);
    await holder.mutation(say, { roomId, phone: 'a', person: null });
    await elsewhere.mutation(say, { roomId: otherId, phone: 'b', person: null });
    await elsewhere.mutation(leave, { roomId: otherId, phone: 'a' });

    const here = await holder.query(list, { roomId, phone: 'a' });
    expect(here.map(({ phone }) => phone)).toEqual(['a']);
  });

  it('keeps a holder’s phone apart from another holder’s under the same id', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('a');
    // The other holder says the same phone id is here, as someone else, and then leaves it.
    await theirs.say('a', 'ana');
    expect(await mine.list('a')).toEqual([
      { phone: 'a', person: null, mine: true },
      // Another holder's phone, whose id the list keeps to itself.
      { phone: null, person: 'ana' },
    ]);

    await theirs.leave('a');
    expect(await mine.list('a')).toEqual([{ phone: 'a', person: null, mine: true }]);
  });

  it('gives a phone’s id only to the holder whose phone it is', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('my phone', 'ana');
    await mine.say('my other tab', 'ana');
    await theirs.say('their phone');

    // Someone who learned another's id could try to write as it.
    function phones(rows: readonly { readonly phone: string | null }[]) {
      return rows.map(({ phone }) => phone ?? '(not given)').toSorted((a, b) => (a < b ? -1 : 1));
    }
    expect(phones(await theirs.list())).toEqual(['(not given)', '(not given)', 'their phone']);
    expect(phones(await mine.list())).toEqual(['(not given)', 'my other tab', 'my phone']);
  });

  it('lets a phone back under its id after it left, though another holder took the id meanwhile', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('a');
    await mine.leave('a');
    await theirs.say('a', 'ana');

    await mine.say('a');
    expect(await mine.list('a')).toEqual([
      { phone: 'a', person: null, mine: true },
      { phone: null, person: 'ana' },
    ]);
  });

  it('refuses an id too long to be one', async () => {
    const mine = backendWith().browser(newRoomId());
    await mine.say('p'.repeat(64), 'q'.repeat(64));
    await expect(mine.say('p'.repeat(65))).rejects.toThrow(/at most 64 characters/);
    await expect(mine.say('p', 'q'.repeat(65))).rejects.toThrow(/at most 64 characters/);
  });
});

describe('a phone that has gone quiet', () => {
  it('is taken off when another speaks, once it has said nothing for over 25 s', async () => {
    const { browser, advance } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('quiet');

    advance(25_000);
    await theirs.say('here');
    expect(await theirs.list()).toHaveLength(2);

    advance(1);
    await theirs.say('here');
    expect(await theirs.list('here')).toEqual([{ phone: 'here', person: null, mine: true }]);
  });

  it('keeps its row when it’s the one speaking, however long it was quiet', async () => {
    const { browser, advance, asNobody } = backendWith();
    const mine = browser(newRoomId());
    /** The rows of the list as stored. A row taken off and put back is another row. */
    async function stored() {
      return asNobody.run(async (ctx) => ctx.db.query('here').collect());
    }
    await mine.say('a', 'ana');
    const before = await stored();
    advance(60 * 60_000);

    // Taking it off and putting it back would tell every phone the list had changed.
    await mine.say('a', 'ana');
    expect(await stored()).toEqual(before);
  });

  it('stays for 2 minutes after it says it’s away, and no longer', async () => {
    const { browser, advance } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('away');
    await mine.away('away');

    advance(120_000);
    await theirs.say('here');
    expect(await theirs.list()).toHaveLength(2);

    advance(1);
    await theirs.say('here');
    expect(await theirs.list()).toEqual([{ phone: 'here', person: null }]);
  });

  it('counts from when it last spoke, once it’s back from being away', async () => {
    const { browser, advance } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    await mine.say('back');
    await mine.away('back');
    await mine.say('back');

    advance(25_001);
    await theirs.say('here');
    expect(await theirs.list()).toEqual([{ phone: 'here', person: null }]);
  });

  it('stays, in a room nobody speaks in, until the hourly sweep', async () => {
    const { browser, advance, sweep: sweepAll } = backendWith();
    const mine = browser(newRoomId());
    const elsewhere = browser(newRoomId());
    await mine.say('last out');

    advance(25_000);
    await sweepAll();
    await elsewhere.say('in another room');
    expect(await mine.list()).toHaveLength(1);

    advance(1);
    await sweepAll();
    expect(await mine.list()).toEqual([]);
  });
});

describe('how many phones a room lists', () => {
  it('holds at most 8 for one holder, not counting any that have gone quiet', async () => {
    const { browser, advance } = backendWith();
    const mine = browser(newRoomId());
    for (let phone = 0; phone < 8; phone++) await mine.say(`p${String(phone)}`);

    await expect(mine.say('p8')).rejects.toThrow(/at most 8 phones in a room/);
    // One already there may still speak, and a place opens when one leaves.
    await mine.say('p7', 'ana');
    await mine.leave('p0');
    await mine.say('p8');
    await expect(mine.say('p9')).rejects.toThrow(/at most 8 phones in a room/);

    // Alone in the room, with nobody else to take its quiet phones off.
    advance(25_001);
    await mine.say('p9');
    expect(await mine.list('p9')).toEqual([{ phone: 'p9', person: null, mine: true }]);
  });

  it('always gives a phone its own row, first, however many others are in the room', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    // 104 phones, from 13 holders.
    for (let holder = 0; holder < 13; holder++) {
      const theirs = browser(roomId);
      for (let phone = 0; phone < 8; phone++)
        await theirs.say(`${String(holder)}-${String(phone)}`);
    }
    const mine = browser(roomId);
    await mine.say('zz', 'ana');

    const here = await mine.list('zz');
    expect(here[0]).toEqual({ phone: 'zz', person: 'ana', mine: true });
    // 100 others, or 99 when its own row is among the first 100 the server reads.
    expect([100, 101]).toContain(here.length);
    expect(here.filter((each) => 'mine' in each)).toHaveLength(1);
  });

  it('holds no more than 200, and still lets those on it speak', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const first = browser(roomId);
    for (let phone = 0; phone < 8; phone++) await first.say(`p${String(phone)}`);
    for (let holder = 1; holder < 25; holder++) {
      const theirs = browser(roomId);
      for (let phone = 0; phone < 8; phone++) await theirs.say(`p${String(phone)}`);
    }

    await expect(browser(roomId).say('one more')).rejects.toThrow(/at most 200 phones/);
    await first.say('p0', 'ana');
  });
});

describe('the hourly sweep', () => {
  it('takes off every phone that has gone, in any room, however many there are', async () => {
    const { browser, advance, sweep: sweepAll, asNobody } = backendWith();
    const rooms = Array.from({ length: 26 }, () => browser(newRoomId()));
    // 208 phones: more than one run of the sweep takes off.
    for (const room of rooms) {
      for (let phone = 0; phone < 8; phone++) await room.say(`p${String(phone)}`);
    }
    const stays = browser(newRoomId());

    advance(25_001);
    await stays.say('still here');
    await sweepAll();
    // The sweep asks Convex to run it again for the rest.
    await asNobody.finishAllScheduledFunctions(() => undefined);

    const left = await Promise.all(rooms.map(async (room) => room.list()));
    expect(left.flat()).toEqual([]);
    expect(await stays.list()).toHaveLength(1);
  });
});

describe('a caller without a pass for the room', () => {
  it.each([
    ['no pass', (roomId: RoomId) => ({ roomId, server: testBackend().asNobody })],
    [
      'a pass for another room',
      (roomId: RoomId) => ({ roomId, server: testBackend().as(newRoomId()) }),
    ],
  ])('is refused by each function, with %s', async (_what, calling) => {
    const { roomId, server } = calling(newRoomId());
    const phone = { roomId, phone: 'a' };

    await expect(server.query(list, phone)).rejects.toThrow(/has no pass for the room/);
    await expect(server.mutation(say, { ...phone, person: null })).rejects.toThrow(/no pass/);
    await expect(server.mutation(away, phone)).rejects.toThrow(/no pass/);
    await expect(server.mutation(leave, phone)).rejects.toThrow(/no pass/);
  });
});
