import { describe, expect, it } from 'vitest';

import { currencyCodeSchema } from '@/domain/money/currency';
import {
  type ItemId,
  type ParticipantId,
  itemIdSchema,
  participantIdSchema,
} from '@/domain/receipt/roomSnapshot';

import {
  type Exchange,
  type Room,
  type RoomChange,
  type RoomChangeKind,
  type RoomIntent,
  applyChange,
  applyChanges,
  compact,
  emptyCopy,
  emptyRoom,
  isLater,
  makeChange,
  mergeRooms,
  messageFor,
  readRoom,
  receive,
  record,
} from './roomChanges';

const eur = currencyCodeSchema.decode('EUR');
const gbp = currencyCodeSchema.decode('GBP');
const usd = currencyCodeSchema.decode('USD');

/** The person id numbered `n`, in the room's own form. */
function person(n: number): ParticipantId {
  return participantIdSchema.parse(
    `urn:split:person:00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`,
  );
}

function item(id: string): ItemId {
  return itemIdSchema.parse(id);
}

/** The `seq`th change `phone` made, at `tick`. */
function change(seq: number, tick: number, phone: string, kind: RoomChangeKind): RoomChange {
  return { ...kind, seq, at: { tick, phone } };
}

/** `room` once `phone` makes and applies each change it means, in turn. */
function made(room: Room, phone: string, intents: readonly RoomIntent[]): Room {
  return intents.reduce((now, intent) => applyChange(now, makeChange(now, phone, intent)), room);
}

/** A room where the euro is the currency, the fries are on the receipt, and Ana and Bob joined. */
function anaAndBob(): Room {
  return made(emptyRoom(), 'opener', [
    { kind: 'currency', currency: eur },
    { kind: 'addItem', item: item('fries'), name: 'Fries' },
    { kind: 'join', person: person(1), name: 'Ana' },
    { kind: 'join', person: person(2), name: 'Bob' },
  ]);
}

function names(room: Room): readonly string[] {
  return readRoom(room).people.map(({ name }) => name);
}

describe('stamps', () => {
  it('counts a later tick as later, whichever phone made it', () => {
    expect(isLater({ tick: 2, phone: 'a' }, { tick: 1, phone: 'z' })).toBe(true);
    expect(isLater({ tick: 1, phone: 'z' }, { tick: 2, phone: 'a' })).toBe(false);
  });

  it('breaks a tie by phone, so every copy picks the same write', () => {
    expect(isLater({ tick: 1, phone: 'b' }, { tick: 1, phone: 'a' })).toBe(true);
    expect(isLater({ tick: 1, phone: 'a' }, { tick: 1, phone: 'b' })).toBe(false);
  });

  it('stamps a phone’s next change one tick past the room, as its next in sequence', () => {
    expect(makeChange(anaAndBob(), 'phone-c', { kind: 'remove', person: person(1) })).toMatchObject(
      { seq: 1, at: { tick: 5, phone: 'phone-c' } },
    );
    expect(makeChange(anaAndBob(), 'opener', { kind: 'remove', person: person(1) })).toMatchObject({
      seq: 5,
    });
  });
});

describe('joining', () => {
  it('lists two people who joined offline at once after everyone already listed', () => {
    const cleo = makeChange(anaAndBob(), 'phone-c', {
      kind: 'join',
      person: person(3),
      name: 'Cleo',
    });
    const dan = makeChange(anaAndBob(), 'phone-d', {
      kind: 'join',
      person: person(4),
      name: 'Dan',
    });

    expect(names(applyChanges(anaAndBob(), [dan, cleo]))).toStrictEqual([
      'Ana',
      'Bob',
      'Cleo',
      'Dan',
    ]);
  });

  /** The colours of the people listed in `room`. */
  function coloursOf(room: Room): readonly number[] {
    return readRoom(room).people.map(({ colourIdx }) => colourIdx);
  }

  /** The colour a join of person `n` by `phone` is given, in the room Ana and Bob are in. */
  function joinColour(n: number, phone: string): number {
    const join = makeChange(anaAndBob(), phone, { kind: 'join', person: person(n), name: 'Cleo' });
    return join.kind === 'join' ? join.colour : -1;
  }

  it('gives a joining person a colour nobody listed has, and they keep it after a removal', () => {
    const [ana, bob] = coloursOf(anaAndBob());
    const room = made(anaAndBob(), 'phone-c', [
      { kind: 'join', person: person(3), name: 'Cleo' },
      { kind: 'remove', person: person(1) },
    ]);

    expect(ana).not.toBe(bob);
    expect(coloursOf(room)).toStrictEqual([bob, joinColour(3, 'phone-c')]);
    expect([ana, bob]).not.toContain(joinColour(3, 'phone-c'));
  });

  it('picks among the least used colours by the joining person’s id, whichever phone joins them', () => {
    const listed = coloursOf(anaAndBob());
    const colours = Array.from({ length: 40 }, (_, n) => joinColour(n + 3, 'phone-c'));

    expect(joinColour(3, 'phone-d')).toBe(colours[0]);
    expect(new Set(colours)).toStrictEqual(
      new Set([0, 1, 2, 3, 4, 5, 6].filter((colour) => !listed.includes(colour))),
    );
  });

  it('gives seven people seven colours, then picks among the least used', () => {
    const joins = Array.from({ length: 9 }, (_, n): RoomIntent => ({
      kind: 'join',
      person: person(n + 1),
      name: 'Ana',
    }));
    const colours = coloursOf(made(emptyRoom(), 'a', joins));

    expect(new Set(colours.slice(0, 7)).size).toBe(7);
    expect(colours[8]).not.toBe(colours[7]);
  });

  it('keeps someone listed after a removed person where they were', () => {
    const room = made(anaAndBob(), 'phone-c', [
      { kind: 'join', person: person(3), name: 'Cleo' },
      { kind: 'remove', person: person(2) },
    ]);

    expect(names(room)).toStrictEqual(['Ana', 'Cleo']);
  });
});

describe('a change that arrives twice, or early', () => {
  it('is applied once, so a phone that reloads before hearing back may send it again', () => {
    const cleo = makeChange(anaAndBob(), 'phone-c', {
      kind: 'join',
      person: person(3),
      name: 'Cleo',
    });
    const once = applyChange(anaAndBob(), cleo);

    expect(applyChange(once, cleo)).toBe(once);
  });

  it('waits for the phone’s earlier changes, so a copy never skips one', () => {
    const first = change(1, 5, 'phone-c', { kind: 'rename', person: person(1), name: 'Annie' });
    const second = change(2, 6, 'phone-c', { kind: 'rename', person: person(2), name: 'Bobby' });
    const early = applyChange(anaAndBob(), second);

    expect(early.version['phone-c']).toBeUndefined();
    expect(names(early)).toStrictEqual(['Ana', 'Bob']);
    expect(names(applyChanges(early, [first, second]))).toStrictEqual(['Annie', 'Bobby']);
  });
});

describe('renaming', () => {
  it('keeps the latest rename, whichever arrives first', () => {
    const earlier = change(1, 5, 'phone-a', { kind: 'rename', person: person(1), name: 'Annie' });
    const later = change(1, 6, 'phone-b', { kind: 'rename', person: person(1), name: 'Anabel' });

    expect(names(applyChanges(anaAndBob(), [later, earlier]))).toStrictEqual(['Anabel', 'Bob']);
  });

  it('never brings back someone removed', () => {
    const removal = change(1, 5, 'phone-a', { kind: 'remove', person: person(1) });
    const rename = change(1, 6, 'phone-b', { kind: 'rename', person: person(1), name: 'Annie' });

    expect(names(applyChanges(anaAndBob(), [removal, rename]))).toStrictEqual(['Bob']);
  });

  it('keeps a rename that arrives before the join it’s about, and shows it once the join does', () => {
    const join = change(1, 5, 'phone-c', {
      kind: 'join',
      person: person(3),
      name: 'Cleo',
      after: person(2),
      colour: 2,
    });
    const rename = change(1, 6, 'phone-d', { kind: 'rename', person: person(3), name: 'Clio' });
    const early = applyChange(anaAndBob(), rename);

    expect(names(early)).toStrictEqual(['Ana', 'Bob']);
    expect(names(applyChange(early, join))).toStrictEqual(['Ana', 'Bob', 'Clio']);
  });
});

describe('claims', () => {
  /** A claim or unclaim of the fries, by Ana unless `who` says otherwise. */
  function claim(seq: number, tick: number, claimed: boolean, who = person(1)): RoomChange {
    return change(seq, tick, 'phone-a', {
      kind: 'claim',
      item: item('fries'),
      person: who,
      claimed,
    });
  }

  it('keeps the latest claim or unclaim of an item by one person, whichever arrives first', () => {
    const unclaim = change(1, 6, 'phone-b', {
      kind: 'claim',
      item: item('fries'),
      person: person(1),
      claimed: false,
    });

    expect(readRoom(applyChanges(anaAndBob(), [unclaim, claim(1, 5, true)])).items).toStrictEqual([
      { id: item('fries'), name: 'Fries', claimedBy: [] },
    ]);
  });

  it('lists each item’s claims in the order its claimants are listed', () => {
    const room = applyChanges(anaAndBob(), [claim(1, 5, true, person(2)), claim(2, 6, true)]);

    expect(readRoom(room).items[0]?.claimedBy).toStrictEqual([person(1), person(2)]);
  });

  it('hides a removed person’s claims, even one made after the removal', () => {
    const removal = change(1, 6, 'phone-b', { kind: 'remove', person: person(1) });
    const room = applyChanges(anaAndBob(), [claim(1, 5, true), removal, claim(2, 7, true)]);

    expect(readRoom(room).items[0]?.claimedBy).toStrictEqual([]);
  });

  it('hides a deleted item, and its claims with it', () => {
    const deletion = change(1, 6, 'phone-b', { kind: 'deleteItem', item: item('fries') });

    expect(readRoom(applyChanges(anaAndBob(), [claim(1, 5, true), deletion])).items).toStrictEqual(
      [],
    );
  });
});

describe('items', () => {
  it('lists an item after the ones its phone listed, keeping the first name it was added with', () => {
    const room = made(anaAndBob(), 'phone-a', [
      { kind: 'addItem', item: item('bread'), name: 'Bread' },
      { kind: 'addItem', item: item('wine'), name: 'Wine' },
    ]);

    expect(readRoom(room).items.map(({ name }) => name)).toStrictEqual(['Fries', 'Bread', 'Wine']);
  });
});

describe('the exchange', () => {
  const fromEur: Exchange = { base: eur, currency: usd, rate: 1.08, date: '2026-12-16' };

  it('reads as written while the receipt is in the currency it’s from', () => {
    const room = made(anaAndBob(), 'phone-a', [{ kind: 'exchange', exchange: fromEur }]);

    expect(readRoom(room).exchange).toStrictEqual(fromEur);
  });

  it('reads as none once the receipt’s currency changes, even if the rate was written later', () => {
    const room = applyChanges(anaAndBob(), [
      change(1, 5, 'phone-b', { kind: 'currency', currency: gbp }),
      change(1, 6, 'phone-a', { kind: 'exchange', exchange: fromEur }),
    ]);

    expect(readRoom(room)).toMatchObject({ currency: gbp, exchange: null });
  });

  it('reads no currency until a copy hears one', () => {
    expect(readRoom(emptyRoom()).currency).toBeNull();
  });
});

describe('changes no copy can trust', () => {
  it('counts an ill-formed change as applied, so the phone’s next ones still apply, and skips it', () => {
    const blank = change(1, 5, 'phone-a', { kind: 'rename', person: person(1), name: '  ' });
    const next = change(2, 6, 'phone-a', { kind: 'rename', person: person(2), name: 'Bobby' });
    const room = applyChanges(anaAndBob(), [blank, next]);

    expect(names(room)).toStrictEqual(['Ana', 'Bobby']);
    expect(room.version['phone-a']).toBe(2);
  });

  it('skips a change of a kind it doesn’t know, so a copy on an older app keeps syncing', () => {
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- stands in for a change from a newer app, whose kind this app's types can't name.
    const fromNewerApp: RoomChange = JSON.parse(
      '{"kind":"split","item":"fries","parts":2,"seq":1,"at":{"tick":5,"phone":"phone-a"}}',
    );
    const room = applyChange(anaAndBob(), fromNewerApp);

    expect(readRoom(room)).toStrictEqual(readRoom(anaAndBob()));
    expect(room.version['phone-a']).toBe(1);
  });

  it('picks the same write on every copy when a reused phone id stamps two writes alike', () => {
    const one = change(1, 5, 'phone-a', { kind: 'rename', person: person(1), name: 'Annie' });
    const other = change(1, 5, 'phone-a', { kind: 'rename', person: person(1), name: 'Anabel' });
    const onOne = applyChange(anaAndBob(), one);
    const onOther = applyChange(anaAndBob(), other);

    expect(mergeRooms(onOne, onOther)).toEqual(mergeRooms(onOther, onOne));
  });
});

describe('a long-lived room', () => {
  it('lists a thousand people, each joined after the last, without running out of stack', () => {
    const joins = Array.from({ length: 1000 }, (_, n): RoomIntent => ({
      kind: 'join',
      person: person(n + 1),
      name: 'Ana',
    }));

    expect(readRoom(made(emptyRoom(), 'a', joins)).people).toHaveLength(1000);
  });

  it('sends the whole room to a copy that lacks changes it dropped, and that copy catches up', () => {
    const server = compact(
      record(record(emptyCopy(), 'opener', { kind: 'currency', currency: eur }), 'opener', {
        kind: 'join',
        person: person(1),
        name: 'Ana',
      }),
    );
    const message = messageFor(server, {});

    expect(message.kind).toBe('whole');
    expect(readRoom(receive(emptyCopy(), message).room)).toStrictEqual(readRoom(server.room));
  });

  it('keeps sending its own unsent changes one by one after it merges a whole room', () => {
    const phone = record(emptyCopy(), 'phone-a', { kind: 'currency', currency: gbp });
    const server = compact(record(emptyCopy(), 'opener', { kind: 'currency', currency: eur }));
    const merged = receive(phone, messageFor(server, phone.room.version));

    expect(messageFor(merged, server.room.version)).toStrictEqual({
      kind: 'changes',
      changes: phone.log,
    });
  });
});

describe('every pair of changes two phones make at once, about the same person and item', () => {
  /** Each kind of change, about Ana and the fries, with a value that differs between the phones. */
  function kinds(phone: 'a' | 'b'): Readonly<Record<string, RoomChangeKind>> {
    const theirs = phone === 'a';
    return {
      join: {
        kind: 'join',
        person: person(theirs ? 3 : 4),
        name: theirs ? 'Cleo' : 'Dan',
        after: person(2),
        colour: 2,
      },
      rename: { kind: 'rename', person: person(1), name: theirs ? 'Annie' : 'Anabel' },
      remove: { kind: 'remove', person: person(1) },
      'add an item': {
        kind: 'addItem',
        item: item(theirs ? 'bread' : 'olives'),
        name: 'Bread',
        after: item('fries'),
      },
      'delete the item': { kind: 'deleteItem', item: item('fries') },
      claim: { kind: 'claim', item: item('fries'), person: person(1), claimed: true },
      unclaim: { kind: 'claim', item: item('fries'), person: person(1), claimed: false },
      currency: { kind: 'currency', currency: theirs ? gbp : usd },
      exchange: {
        kind: 'exchange',
        exchange: {
          base: eur,
          currency: theirs ? usd : gbp,
          rate: theirs ? 1.08 : 0.85,
          date: null,
        },
      },
      'exchange from another currency': {
        kind: 'exchange',
        exchange: { base: gbp, currency: usd, rate: 1.27, date: null },
      },
    };
  }

  const ticks = [
    ['earlier', 5, 6],
    ['at the same tick', 5, 5],
    ['later', 6, 5],
  ] as const;
  const cases = Object.keys(kinds('a')).flatMap((onA) =>
    Object.keys(kinds('b')).flatMap((onB) =>
      ticks.map(([when, tickA, tickB]) => ({ onA, onB, when, tickA, tickB })),
    ),
  );

  // Every pair, every order, a resend, and a whole-room merge, rather than the share of them a
  // random run reaches.
  it.each(cases)(
    'reads the same however they meet: $onA on one phone, $when, and $onB on another',
    ({ onA, onB, tickA, tickB }) => {
      const fromA = kinds('a')[onA];
      const fromB = kinds('b')[onB];
      if (fromA === undefined || fromB === undefined) throw new Error('No such kind.');
      const a = change(1, tickA, 'phone-a', fromA);
      const b = change(1, tickB, 'phone-b', fromB);
      const met = [
        applyChanges(anaAndBob(), [a, b]),
        applyChanges(anaAndBob(), [b, a]),
        applyChanges(anaAndBob(), [a, b, a]),
        applyChanges(anaAndBob(), [b, a, b]),
        mergeRooms(applyChange(anaAndBob(), a), applyChange(anaAndBob(), b)),
      ];

      met.forEach((room) => expect(room).toEqual(met[0]));
    },
  );
});
