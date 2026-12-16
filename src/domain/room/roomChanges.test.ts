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
  applyChange,
  applyChanges,
  emptyRoom,
  isLater,
  nextStamp,
  readRoom,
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

/** A change `phone` made at `tick`, whose id is `id`. */
function change(id: string, tick: number, phone: string, kind: RoomChangeKind): RoomChange {
  return { ...kind, id, at: { tick, phone } };
}

/** A room where Ana and Bob joined, in that order, and the server has fries. */
function anaAndBob(): Room {
  return applyChanges(emptyRoom(eur), [
    change('fries', 1, 'a', { kind: 'addItem', item: item('fries'), name: 'Fries' }),
    change('ana', 2, 'a', { kind: 'join', person: person(1), name: 'Ana' }),
    change('bob', 3, 'b', { kind: 'join', person: person(2), name: 'Bob' }),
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

  it('breaks a tie by phone, so every phone picks the same write', () => {
    expect(isLater({ tick: 1, phone: 'b' }, { tick: 1, phone: 'a' })).toBe(true);
    expect(isLater({ tick: 1, phone: 'a' }, { tick: 1, phone: 'b' })).toBe(false);
  });

  it('stamps the next change one tick past the room it was made on', () => {
    expect(nextStamp(anaAndBob().tick, 'c')).toStrictEqual({ tick: 4, phone: 'c' });
  });
});

describe('joining', () => {
  it('places someone who joined offline after everyone the server already had', () => {
    // Cleo joined offline at tick 3, before Bob, whose phone reached the server first. Yjs put Cleo
    // before Bob on every phone once they heard each other; the server places her after him.
    const room = applyChanges(anaAndBob(), [
      change('cleo', 3, 'c', { kind: 'join', person: person(3), name: 'Cleo' }),
    ]);

    expect(readRoom(room).people).toStrictEqual([
      { id: person(1), name: 'Ana', colourIdx: 0 },
      { id: person(2), name: 'Bob', colourIdx: 1 },
      { id: person(3), name: 'Cleo', colourIdx: 2 },
    ]);
  });

  it('keeps a removed person’s place, so nobody after them changes colour', () => {
    const room = applyChanges(anaAndBob(), [
      change('remove-ana', 4, 'a', { kind: 'remove', person: person(1) }),
      change('cleo', 5, 'c', { kind: 'join', person: person(3), name: 'Cleo' }),
    ]);

    expect(readRoom(room).people.map(({ colourIdx }) => colourIdx)).toStrictEqual([1, 2]);
  });

  it('wraps colours after seven people', () => {
    const joins = Array.from({ length: 8 }, (_, n) =>
      change(`join-${String(n)}`, n + 1, 'a', {
        kind: 'join',
        person: person(n + 1),
        name: 'Ana',
      }),
    );

    expect(
      readRoom(applyChanges(emptyRoom(eur), joins)).people.map(({ colourIdx }) => colourIdx),
    ).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 0]);
  });

  it('ignores a second join for someone already in the room, under another change id', () => {
    const room = anaAndBob();
    const again = applyChange(
      room,
      change('ana-again', 9, 'c', { kind: 'join', person: person(1), name: 'Anna' }),
    );

    expect(readRoom(again)).toStrictEqual(readRoom(room));
    expect(again.nextPersonPlace).toBe(room.nextPersonPlace);
  });
});

describe('a change sent twice', () => {
  it('is applied once, so a phone that reloads before hearing back may send it again', () => {
    const cleo = change('cleo', 4, 'c', { kind: 'join', person: person(3), name: 'Cleo' });
    const once = applyChange(anaAndBob(), cleo);

    expect(applyChange(once, cleo)).toBe(once);
  });
});

describe('renaming', () => {
  it('keeps the latest rename, even when an earlier one reaches the server after it', () => {
    const room = applyChanges(anaAndBob(), [
      change('later', 6, 'b', { kind: 'rename', person: person(1), name: 'Anabel' }),
      change('earlier', 5, 'a', { kind: 'rename', person: person(1), name: 'Annie' }),
    ]);

    expect(names(room)).toStrictEqual(['Anabel', 'Bob']);
  });

  it('never brings back someone removed', () => {
    const room = applyChanges(anaAndBob(), [
      change('remove-ana', 4, 'a', { kind: 'remove', person: person(1) }),
      change('rename-ana', 5, 'b', { kind: 'rename', person: person(1), name: 'Annie' }),
    ]);

    expect(names(room)).toStrictEqual(['Bob']);
  });

  it('skips a rename of someone the server hasn’t heard of', () => {
    const room = anaAndBob();

    expect(
      readRoom(
        applyChange(
          room,
          change('rename', 4, 'a', { kind: 'rename', person: person(9), name: 'Zed' }),
        ),
      ),
    ).toStrictEqual(readRoom(room));
  });
});

describe('claims', () => {
  /** A claim or unclaim of the fries, by Ana unless `who` says otherwise. */
  function claim(id: string, tick: number, claimed: boolean, who = person(1)): RoomChange {
    return change(id, tick, 'a', { kind: 'claim', item: item('fries'), person: who, claimed });
  }

  it('keeps the latest claim or unclaim of an item by one person', () => {
    const room = applyChanges(anaAndBob(), [claim('unclaim', 6, false), claim('claim', 5, true)]);

    expect(readRoom(room).items).toStrictEqual([
      { id: item('fries'), name: 'Fries', claimedBy: [] },
    ]);
  });

  it('lists each item’s claims in the order its claimants joined', () => {
    const room = applyChanges(anaAndBob(), [
      claim('claim-bob', 4, true, person(2)),
      claim('claim-ana', 5, true, person(1)),
    ]);

    expect(readRoom(room).items[0]?.claimedBy).toStrictEqual([person(1), person(2)]);
  });

  it('deletes a removed person’s claims, and stores none made for them after', () => {
    const room = applyChanges(anaAndBob(), [
      claim('claim', 4, true),
      change('remove-ana', 5, 'b', { kind: 'remove', person: person(1) }),
      claim('claim-again', 6, true),
    ]);

    expect(room.claims).toStrictEqual({});
  });

  it('deletes a deleted item’s claims, and stores none made on it after', () => {
    const room = applyChanges(anaAndBob(), [
      claim('claim', 4, true),
      change('delete', 5, 'b', { kind: 'deleteItem', item: item('fries') }),
      claim('claim-again', 6, true),
    ]);

    expect(room.claims).toStrictEqual({});
    expect(readRoom(room).items).toStrictEqual([]);
  });

  it('stores no claim on an item the server hasn’t heard of', () => {
    const room = applyChange(
      anaAndBob(),
      change('claim', 4, 'a', {
        kind: 'claim',
        item: item('bread'),
        person: person(1),
        claimed: true,
      }),
    );

    expect(room.claims).toStrictEqual({});
  });

  it('skips removing or deleting what the server hasn’t heard of', () => {
    const room = anaAndBob();
    const after = applyChanges(room, [
      change('remove', 4, 'a', { kind: 'remove', person: person(9) }),
      change('delete', 5, 'a', { kind: 'deleteItem', item: item('bread') }),
    ]);

    expect(readRoom(after)).toStrictEqual(readRoom(room));
  });
});

describe('items', () => {
  it('lists items in the order the server heard of them, ignoring one added twice', () => {
    const room = applyChanges(anaAndBob(), [
      change('bread', 4, 'a', { kind: 'addItem', item: item('bread'), name: 'Bread' }),
      change('bread-again', 5, 'b', { kind: 'addItem', item: item('bread'), name: 'Rolls' }),
    ]);

    expect(readRoom(room).items.map(({ name }) => name)).toStrictEqual(['Fries', 'Bread']);
  });
});

describe('the exchange', () => {
  const fromEur: Exchange = { base: eur, currency: usd, rate: 1.08, date: '2026-12-16' };

  it('reads as written while the receipt is in the currency it’s from', () => {
    const room = applyChange(
      anaAndBob(),
      change('x', 4, 'a', { kind: 'exchange', exchange: fromEur }),
    );

    expect(readRoom(room).exchange).toStrictEqual(fromEur);
  });

  it('reads as none once the receipt’s currency changes, even if the rate was written later', () => {
    const room = applyChanges(anaAndBob(), [
      change('currency', 4, 'b', { kind: 'currency', currency: gbp }),
      change('x', 5, 'a', { kind: 'exchange', exchange: fromEur }),
    ]);

    expect(readRoom(room)).toMatchObject({ currency: gbp, exchange: null });
  });
});

describe('every pair of changes two phones make at once, about the same person and item', () => {
  /** Each kind of change, about Ana and the fries, with a value that differs between the phones. */
  function kinds(phone: 'a' | 'b'): Readonly<Record<string, RoomChangeKind>> {
    const theirs = phone === 'a';
    return {
      join: { kind: 'join', person: person(theirs ? 3 : 4), name: theirs ? 'Cleo' : 'Dan' },
      rename: { kind: 'rename', person: person(1), name: theirs ? 'Annie' : 'Anabel' },
      remove: { kind: 'remove', person: person(1) },
      'add an item': { kind: 'addItem', item: item(theirs ? 'bread' : 'olives'), name: 'Bread' },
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

  /** What a room reads, leaving out the order joins and new items arrived in, which may differ. */
  function settled(room: Room) {
    const shown = readRoom(room);
    return {
      people: shown.people.map(({ id, name }) => `${id} ${name}`).toSorted(),
      items: shown.items.map(({ id, claimedBy }) => `${id} ${claimedBy.join(' ')}`).toSorted(),
      currency: shown.currency,
      exchange: shown.exchange,
    };
  }

  const ticks = [
    ['earlier', 4, 5],
    ['at the same tick', 5, 5],
    ['later', 5, 4],
  ] as const;
  const cases = Object.keys(kinds('a')).flatMap((onA) =>
    Object.keys(kinds('b')).flatMap((onB) =>
      ticks.map(([when, tickA, tickB]) => ({ onA, onB, when, tickA, tickB })),
    ),
  );

  // Every pair, every order and a resend, rather than the share of them a random run reaches.
  it.each(cases)(
    'reads the same whichever reaches the server first: $onA on one phone, $when, and $onB on another',
    ({ onA, onB, tickA, tickB }) => {
      const fromA = kinds('a')[onA];
      const fromB = kinds('b')[onB];
      if (fromA === undefined || fromB === undefined) throw new Error('No such kind.');
      const a = change('from-a', tickA, 'phone-a', fromA);
      const b = change('from-b', tickB, 'phone-b', fromB);
      const deliveries = [
        [a, b],
        [b, a],
        [a, b, a],
        [b, a, b],
      ].map((order) => settled(applyChanges(anaAndBob(), order)));

      deliveries.forEach((delivered) => expect(delivered).toStrictEqual(deliveries[0]));
    },
  );
});
