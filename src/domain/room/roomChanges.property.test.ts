import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type CurrencyCode, currencyCodeSchema } from '@/domain/money/currency';
import {
  type ItemId,
  type ParticipantId,
  createParticipantId,
  itemIdSchema,
} from '@/domain/receipt/roomSnapshot';

import {
  type Exchange,
  type Room,
  type RoomChange,
  type RoomChangeKind,
  type ShownRoom,
  type Stamp,
  applyChanges,
  emptyRoom,
  isLater,
  nextStamp,
  readRoom,
} from './roomChanges';

// Phones that each keep the changes they made until the server has them, send them now and then,
// and now and then hear the room back, as phones at a table with patchy signal do. The server
// applies each change as it arrives, through the same `applyChange` the phones read with.

const PHONES = 3;
const PHONE_NAMES = ['phone-a', 'phone-b', 'phone-c'] as const;

/** What happens on the phones in a room, in turn. */
type Happening =
  | { readonly kind: 'join'; readonly phone: number; readonly name: string }
  | { readonly kind: 'remove'; readonly phone: number; readonly which: number }
  | {
      readonly kind: 'rename';
      readonly phone: number;
      readonly which: number;
      readonly name: string;
    }
  | {
      readonly kind: 'claim';
      readonly phone: number;
      readonly which: number;
      readonly item: number;
      /** Written as given, not toggled, so two phones that see the same room can disagree. */
      readonly claimed: boolean;
    }
  | {
      readonly kind: 'exchange';
      readonly phone: number;
      readonly currency: string;
      readonly rate: number;
    }
  | { readonly kind: 'currency'; readonly phone: number; readonly currency: string }
  | { readonly kind: 'addItem'; readonly phone: number }
  | { readonly kind: 'deleteItem'; readonly phone: number; readonly which: number }
  /** The phone sends every change it holds, as it does on reconnecting, even ones sent before. */
  | { readonly kind: 'send'; readonly phone: number }
  /** The phone hears the room back, and forgets the changes the server has. */
  | { readonly kind: 'hear'; readonly phone: number };

const phone = fc.nat({ max: PHONES - 1 });
// Few names, so two phones often join with the same one, or with the name of someone removed.
const name = fc.constantFrom('Bob', 'bob', 'Ana', 'Zoë', '李');
const currencyText = fc.constantFrom('EUR', 'GBP', 'USD');
const rate = fc.constantFrom(0.85, 1.08, 150.5, 2);
// Which person or item a change is about, from the few at the table, so phones often pick the same
// one: with any whole number, a claim and an unclaim of one pair raced in 3.5% of runs.
const which = fc.nat({ max: 3 });

const changing = [
  fc.record({ kind: fc.constant('join' as const), phone, name }),
  fc.record({ kind: fc.constant('remove' as const), phone, which }),
  fc.record({ kind: fc.constant('rename' as const), phone, which, name }),
  // Claims weigh three times the rest, as the table's most common change; at one weight, a claim
  // and an unclaim of one pair raced in under 5% of runs.
  {
    arbitrary: fc.record({
      kind: fc.constant('claim' as const),
      phone,
      which,
      item: which,
      claimed: fc.boolean(),
    }),
    weight: 3,
  },
  fc.record({ kind: fc.constant('exchange' as const), phone, currency: currencyText, rate }),
  fc.record({ kind: fc.constant('currency' as const), phone, currency: currencyText }),
  fc.record({ kind: fc.constant('addItem' as const), phone }),
  fc.record({ kind: fc.constant('deleteItem' as const), phone, which }),
] as const;
const happening: fc.Arbitrary<Happening> = fc.oneof(
  ...changing,
  { arbitrary: fc.record({ kind: fc.constant('send' as const), phone }), weight: 2 },
  { arbitrary: fc.record({ kind: fc.constant('hear' as const), phone }), weight: 2 },
);
const phoneIndexes = Array.from({ length: PHONES }, (_, index) => index);
/**
 * A round at the table: each phone makes a few changes without hearing the others, then some
 * phones send, in any order, one maybe twice, and some hear back. A phone that doesn't send stays
 * offline into the next round. Changes made in one round are concurrent, which a random walk of
 * sends and hears rarely makes: measured on #448, it raced a rename and a removal of one person in
 * 0% of runs, and rounds in 22%.
 */
const round: fc.Arbitrary<readonly Happening[]> = fc
  .record({
    bursts: fc.array(fc.array(fc.oneof(...changing), { maxLength: 4 }), {
      minLength: PHONES,
      maxLength: PHONES,
    }),
    senders: fc.shuffledSubarray(phoneIndexes),
    sentAgain: fc.option(phone),
    hearers: fc.subarray(phoneIndexes),
  })
  .map(({ bursts, senders, sentAgain, hearers }) => [
    ...bursts.flatMap((burst, index) => burst.map((what) => ({ ...what, phone: index }))),
    ...[...senders, ...(sentAgain === null ? [] : [sentAgain])].map((index) => ({
      kind: 'send' as const,
      phone: index,
    })),
    ...hearers.map((index) => ({ kind: 'hear' as const, phone: index })),
  ]);
/** Rounds mostly, and sometimes a free walk of changes, sends and hears, for what rounds miss. */
const happenings: fc.Arbitrary<readonly Happening[]> = fc.oneof(
  { arbitrary: fc.array(round, { maxLength: 6 }).map((rounds) => rounds.flat()), weight: 3 },
  { arbitrary: fc.array(happening, { maxLength: 40 }), weight: 1 },
);
/** Changes only, so the phones never reach the server while they make them. */
const offlineHappenings = fc.array(fc.oneof(...changing), { maxLength: 30 });

type Phone = {
  readonly name: string;
  /** The room as this phone last heard it from the server. */
  readonly heard: Room;
  /** The changes this phone made that the server hadn't applied when it last heard. */
  readonly unsent: readonly RoomChange[];
};

/** A change written down, with the stamp it was made with. */
type Named = { readonly id: ParticipantId; readonly name: string; readonly at: Stamp };

/** What the phones did, to check the room against. */
type Log = {
  readonly joined: readonly ParticipantId[];
  readonly removed: readonly ParticipantId[];
  readonly named: readonly Named[];
  readonly deleted: readonly ItemId[];
  readonly exchanges: readonly Exchange[];
  readonly changes: readonly RoomChange[];
  readonly itemsAdded: number;
  /** For each change, the ids of the changes its phone had applied when it made it. */
  readonly knew: Readonly<Record<string, readonly string[]>>;
  /** The id of each change each time a phone sent it. */
  readonly sent: readonly string[];
};

type World = { readonly server: Room; readonly phones: readonly Phone[]; readonly log: Log };

const eur = currencyCodeSchema.decode('EUR');
const fries = itemIdSchema.parse('fries');

function code(text: string): CurrencyCode {
  return currencyCodeSchema.decode(text);
}

/** The id the `made`th join makes: random on a real phone, so never the same twice. */
function personId(made: number): ParticipantId {
  const digits = made.toString(16).padStart(12, '0');
  return createParticipantId(() => `00000000-0000-4000-8000-${digits}`);
}

const seated = [
  { id: personId(901), name: 'Ana' },
  { id: personId(902), name: 'Bob' },
  { id: personId(903), name: 'Cleo' },
] as const;

/** The changes that open the room: two items, and three people already at the table. */
const OPENING: readonly RoomChange[] = [
  {
    id: 'opening-fries',
    at: { tick: 1, phone: 'server' },
    kind: 'addItem',
    item: fries,
    name: 'Fries',
  },
  {
    id: 'opening-wine',
    at: { tick: 2, phone: 'server' },
    kind: 'addItem',
    item: itemIdSchema.parse('wine'),
    name: 'Wine',
  },
  ...seated.map(({ id, name: seatedName }, index): RoomChange => ({
    id: `opening-${seatedName}`,
    at: { tick: 3 + index, phone: 'server' },
    kind: 'join',
    person: id,
    name: seatedName,
  })),
];

/**
 * The room as the server stores it between calls: written as JSON and read back, as a Convex
 * document is, so a value JSON can't hold shows up as a difference.
 */
function stored(room: Room): Room {
  // oxlint-disable-next-line typescript/no-unsafe-return -- stands in for Convex storage, reading back a value written from a Room on the line itself.
  return JSON.parse(JSON.stringify(room));
}

/**
 * A room every phone has heard, with two items and three people, so phones change the same rows
 * from their first round. Starting with one item and nobody, two phones changed the same person
 * in under 1% of runs, measured on #448.
 */
function opening(): World {
  const server = stored(applyChanges(emptyRoom(eur), OPENING));
  return {
    server,
    phones: PHONE_NAMES.map((phoneName) => ({ name: phoneName, heard: server, unsent: [] })),
    log: {
      joined: seated.map(({ id }) => id),
      removed: [],
      named: OPENING.flatMap((change) =>
        change.kind === 'join' ? [{ id: change.person, name: change.name, at: change.at }] : [],
      ),
      deleted: [],
      exchanges: [],
      changes: [],
      itemsAdded: 0,
      knew: {},
      sent: [],
    },
  };
}

/** The room as `on` shows it: what it heard, with the changes the server doesn't have yet. */
function viewOf(on: Phone): Room {
  return applyChanges(on.heard, on.unsent);
}

function withPhone(world: World, index: number, changed: Phone): readonly Phone[] {
  return world.phones.map((each, at) => (at === index ? changed : each));
}

/** `world` once phone `index` makes `kind`, with `log` written down as it made it. */
function make(
  world: World,
  index: number,
  kind: RoomChangeKind,
  log: (at: Stamp) => Partial<Log>,
): World {
  const on = world.phones[index];
  if (on === undefined) throw new Error(`There is no phone ${String(index)}.`);
  const at = nextStamp(viewOf(on).tick, on.name);
  const change: RoomChange = { ...kind, id: `change-${String(world.log.changes.length)}`, at };
  return {
    ...world,
    phones: withPhone(world, index, { ...on, unsent: [...on.unsent, change] }),
    log: {
      ...world.log,
      ...log(at),
      changes: [...world.log.changes, change],
      knew: { ...world.log.knew, [change.id]: viewOf(on).applied },
    },
  };
}

/** Picks the `which`th of `list`, wrapped, or nothing from an empty list. */
function pick<T>(list: readonly T[], which: number): T | undefined {
  return list[which % Math.max(list.length, 1)];
}

/** Makes `what` happen in `world`. */
function happen(world: World, what: Happening): World {
  const on = world.phones[what.phone];
  if (on === undefined) throw new Error(`There is no phone ${String(what.phone)}.`);
  const shown = readRoom(viewOf(on));
  const { log } = world;
  switch (what.kind) {
    case 'join': {
      const id = personId(log.joined.length + 1);
      return make(world, what.phone, { kind: 'join', person: id, name: what.name }, (at) => ({
        joined: [...log.joined, id],
        named: [...log.named, { id, name: what.name, at }],
      }));
    }
    case 'remove': {
      const person = pick(shown.people, what.which);
      if (person === undefined) return world;
      return make(world, what.phone, { kind: 'remove', person: person.id }, () => ({
        removed: [...log.removed, person.id],
      }));
    }
    case 'rename': {
      const person = pick(shown.people, what.which);
      if (person === undefined) return world;
      return make(
        world,
        what.phone,
        { kind: 'rename', person: person.id, name: what.name },
        (at) => ({ named: [...log.named, { id: person.id, name: what.name, at }] }),
      );
    }
    case 'claim': {
      const person = pick(shown.people, what.which);
      const item = pick(shown.items, what.item);
      if (person === undefined || item === undefined) return world;
      return make(
        world,
        what.phone,
        { kind: 'claim', item: item.id, person: person.id, claimed: what.claimed },
        () => ({}),
      );
    }
    case 'exchange': {
      // As a phone writes a rate it fetched, from the receipt's currency it shows now.
      const exchange: Exchange = {
        base: shown.currency,
        currency: code(what.currency),
        rate: what.rate,
        date: '2026-12-16',
      };
      return make(world, what.phone, { kind: 'exchange', exchange }, () => ({
        exchanges: [...log.exchanges, exchange],
      }));
    }
    case 'currency': {
      // As the app does: the currency changes, and the exchange is written again from it, its
      // rate cleared until one is fetched for the new currency.
      const currency = code(what.currency);
      const changed = make(world, what.phone, { kind: 'currency', currency }, () => ({}));
      if (shown.exchange === null) return changed;
      const exchange: Exchange = { ...shown.exchange, base: currency, rate: null, date: null };
      return make(changed, what.phone, { kind: 'exchange', exchange }, () => ({
        exchanges: [...changed.log.exchanges, exchange],
      }));
    }
    case 'addItem': {
      // Random on a real phone, so never the same twice.
      const item = itemIdSchema.parse(`item-${String(log.itemsAdded + 1)}`);
      return make(world, what.phone, { kind: 'addItem', item, name: 'Bread' }, () => ({
        itemsAdded: log.itemsAdded + 1,
      }));
    }
    case 'deleteItem': {
      const item = pick(shown.items, what.which);
      if (item === undefined) return world;
      return make(world, what.phone, { kind: 'deleteItem', item: item.id }, () => ({
        deleted: [...log.deleted, item.id],
      }));
    }
    case 'send':
      return {
        ...world,
        server: stored(applyChanges(world.server, on.unsent)),
        log: { ...log, sent: [...log.sent, ...on.unsent.map((change) => change.id)] },
      };
    case 'hear':
      return {
        ...world,
        phones: withPhone(world, what.phone, {
          ...on,
          heard: world.server,
          unsent: on.unsent.filter((change) => !world.server.applied.includes(change.id)),
        }),
      };
  }
}

/** Every phone sends what it holds, then every phone hears the room back. */
function settle(world: World): World {
  const sent = world.phones.reduce(
    (now, _phone, index) => happen(now, { kind: 'send', phone: index }),
    world,
  );
  return sent.phones.reduce(
    (now, _phone, index) => happen(now, { kind: 'hear', phone: index }),
    sent,
  );
}

function run(world: World, what: readonly Happening[]): World {
  return what.reduce(happen, world);
}

/** What every phone shows once the room has settled. */
function shownOnEveryPhone(world: World): readonly ShownRoom[] {
  return world.phones.map((each) => readRoom(viewOf(each)));
}

/** Orders by id, the same on every machine. */
function byId(a: { readonly id: string }, b: { readonly id: string }): number {
  return a.id < b.id ? -1 : 1;
}

/** `shown`, leaving out what depends on the order the server heard of people and items. */
function whatever(shown: ShownRoom) {
  return {
    people: shown.people.map(({ id, name: shownName }) => ({ id, name: shownName })).toSorted(byId),
    items: shown.items
      .map(({ id, claimedBy }) => ({ id, claimedBy: claimedBy.toSorted() }))
      .toSorted(byId),
    currency: shown.currency,
    exchange: shown.exchange,
  };
}

describe('a room whose phones send their changes to a server now and then', () => {
  it('reads the same on every phone, once each has sent and heard', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const [first, ...rest] = shownOnEveryPhone(settle(run(opening(), what)));
        rest.forEach((shown) => expect(shown).toStrictEqual(first));
      }),
    );
  });

  // The rule Yjs couldn't keep (docs/engineering/sync.meta.md, "An offline join can move
  // people"): a join made offline was placed after the last person that phone knew of, so people
  // who joined on other phones meanwhile could come after it, and change colour.
  it('never moves anyone the server lists, nor changes their colour, whatever reaches it later', () => {
    fc.assert(
      fc.property(happenings, happenings, (before, after) => {
        const earlier = run(opening(), before);
        const listed = readRoom(earlier.server).people.map(({ id, colourIdx }) => ({
          id,
          colourIdx,
        }));

        shownOnEveryPhone(settle(run(earlier, after))).forEach((shown) => {
          const now = shown.people.map(({ id, colourIdx }) => ({ id, colourIdx }));
          const stayed = listed.filter(({ id }) => now.some((person) => person.id === id));
          expect(now.filter(({ id }) => stayed.some((person) => person.id === id))).toStrictEqual(
            stayed,
          );
        });
      }),
    );
  });

  it('lists people in the order the server heard of their joins, not the order they were made in', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const joinedInTurn = settled.server.applied.flatMap((id) => {
          const change = [...OPENING, ...settled.log.changes].find((made) => made.id === id);
          return change?.kind === 'join' && !settled.log.removed.includes(change.person)
            ? [change.person]
            : [];
        });
        shownOnEveryPhone(settled).forEach((shown) => {
          expect(shown.people.map(({ id }) => id)).toStrictEqual(joinedInTurn);
        });
      }),
    );
  });

  // Places count everyone who joined, removed people included (docs/engineering/sync.md), so two
  // people shown near each other can be seven places apart. Found by the seeded rounds on #448: the
  // property checked positions in the shown list, which removals, rare before, made wrong.
  it('gives no two people fewer than seven places apart the same colour', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { server } = settle(run(opening(), what));
        const placed = readRoom(server).people.map(({ id, colourIdx }) => ({
          colourIdx,
          place: server.people[id]?.place ?? Number.NaN,
        }));
        placed.forEach((one, at) =>
          placed.slice(at + 1).forEach((other) => {
            if (Math.abs(one.place - other.place) < 7) {
              expect(other.colourIdx).not.toBe(one.colourIdx);
            }
          }),
        );
      }),
    );
  });

  it('reads the same whatever order the phones’ offline changes reach the server in, and however often', () => {
    fc.assert(
      fc.property(
        happenings,
        offlineHappenings,
        fc.shuffledSubarray([0, 1, 2], { minLength: PHONES, maxLength: PHONES }),
        phone,
        (before, offline, order, resent) => {
          const offlineWorld = run(settle(run(opening(), before)), offline);
          const batches = offlineWorld.phones.map((each) => each.unsent);
          const inTurn = applyChanges(offlineWorld.server, batches.flat());
          const shuffled = [...order, resent].reduce(
            (room, index) => applyChanges(room, batches[index] ?? []),
            offlineWorld.server,
          );
          expect(whatever(readRoom(shuffled))).toStrictEqual(whatever(readRoom(inTurn)));
        },
      ),
    );
  });

  it('changes nothing when the server gets a change it already has', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        expect(applyChanges(settled.server, settled.log.changes.toReversed())).toStrictEqual(
          settled.server,
        );
      }),
    );
  });

  it('lists exactly the people who joined and were not removed, each once, whatever their names', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const kept = settled.log.joined.filter((id) => !settled.log.removed.includes(id));
        shownOnEveryPhone(settled).forEach((shown) => {
          expect(shown.people.map(({ id }) => id).toSorted()).toStrictEqual(kept.toSorted());
        });
      }),
    );
  });

  it('shows each person by the name of the latest join or rename of them, whatever order they arrived in', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        shownOnEveryPhone(settled).forEach((shown) => {
          shown.people.forEach(({ id, name: shownName }) => {
            const latest = settled.log.named
              .filter((named) => named.id === id)
              .reduce((a, b) => (isLater(b.at, a.at) ? b : a));
            expect(shownName).toBe(latest.name);
          });
        });
      }),
    );
  });

  it('shows each claim as the latest claim or unclaim of that pair, whatever order they arrived in', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const claims = settled.log.changes.filter(
          (change): change is Extract<RoomChange, { readonly kind: 'claim' }> =>
            change.kind === 'claim',
        );
        shownOnEveryPhone(settled).forEach((shown) => {
          shown.items.forEach((item) => {
            shown.people.forEach((person) => {
              const latest = claims
                .filter((claim) => claim.item === item.id && claim.person === person.id)
                .reduce<(typeof claims)[number] | null>(
                  (a, b) => (a === null || isLater(b.at, a.at) ? b : a),
                  null,
                );
              expect(item.claimedBy.includes(person.id)).toBe(latest?.claimed ?? false);
            });
          });
        });
      }),
    );
  });

  it('shows no deleted item, and no claim by anyone removed', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        shownOnEveryPhone(settled).forEach((shown) => {
          shown.items.forEach((item) => {
            expect(settled.log.deleted).not.toContain(item.id);
            settled.log.removed.forEach((id) => expect(item.claimedBy).not.toContain(id));
          });
        });
      }),
    );
  });

  it('reads the exchange as one phone wrote it, and only beside the receipt currency it is from', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        shownOnEveryPhone(settled).forEach((shown) => {
          if (shown.exchange === null) return;
          expect(settled.log.exchanges).toContainEqual(shown.exchange);
          expect(shown.exchange.base).toBe(shown.currency);
        });
      }),
    );
  });
});

/** Checks the rules the room's tables keep whatever happens, on the server and on a phone. */
function expectWellFormed(room: Room, changes: readonly RoomChange[]): void {
  const people = Object.values(room.people);
  const items = Object.values(room.items);
  Object.keys(room.claims).forEach((key) => {
    const [item, person] = key.split('::');
    const claimant = people.find((each) => each.id === person);
    const claimed = items.find((each) => each.id === item);
    expect(claimant?.removed).toBe(false);
    expect(claimed?.deleted).toBe(false);
  });
  expect(new Set(people.map(({ place }) => place)).size).toBe(people.length);
  expect(new Set(items.map(({ place }) => place)).size).toBe(items.length);
  people.forEach(({ place }) => expect(place).toBeLessThan(room.nextPersonPlace));
  items.forEach(({ place }) => expect(place).toBeLessThan(room.nextItemPlace));
  expect(new Set(room.applied).size).toBe(room.applied.length);
  changes
    .filter((change) => room.applied.includes(change.id))
    .forEach((change) => expect(change.at.tick).toBeLessThanOrEqual(room.tick));
}

/** Whether neither phone had heard of the other's change when it made its own. */
function concurrent(log: Log, a: RoomChange, b: RoomChange): boolean {
  return (
    a.at.phone !== b.at.phone &&
    !(log.knew[b.id] ?? []).includes(a.id) &&
    !(log.knew[a.id] ?? []).includes(b.id)
  );
}

function aboutPerson(change: RoomChange): ParticipantId | null {
  return 'person' in change ? change.person : null;
}

function aboutItem(change: RoomChange): ItemId | null {
  return 'item' in change ? change.item : null;
}

/** Each race on one row the rules decide, by the kinds of the two changes. */
const RACES: Readonly<Record<string, (a: RoomChange, b: RoomChange) => boolean>> = {
  'a rename and a removal of one person': (a, b) =>
    a.kind === 'rename' && b.kind === 'remove' && a.person === b.person,
  'two renames of one person': (a, b) =>
    a.kind === 'rename' && b.kind === 'rename' && a.person === b.person,
  'two removals of one person': (a, b) =>
    a.kind === 'remove' && b.kind === 'remove' && a.person === b.person,
  'a claim and a removal of the claimant': (a, b) =>
    a.kind === 'claim' && b.kind === 'remove' && a.person === b.person,
  'a claim and a deletion of the item': (a, b) =>
    a.kind === 'claim' && b.kind === 'deleteItem' && a.item === b.item,
  'a claim and an unclaim of one pair': (a, b) =>
    a.kind === 'claim' &&
    b.kind === 'claim' &&
    a.person === b.person &&
    a.item === b.item &&
    a.claimed !== b.claimed,
  'two exchanges': (a, b) => a.kind === 'exchange' && b.kind === 'exchange',
  'a currency and an exchange': (a, b) => a.kind === 'currency' && b.kind === 'exchange',
  'two joins': (a, b) => a.kind === 'join' && b.kind === 'join',
};

/** Whether two changes are about the same person or item. */
function sameRow([a, b]: readonly [RoomChange, RoomChange]): boolean {
  return (
    (aboutPerson(a) !== null && aboutPerson(a) === aboutPerson(b)) ||
    (aboutItem(a) !== null && aboutItem(a) === aboutItem(b))
  );
}

/** The races and faults a run reached. */
function reached(what: readonly Happening[]): ReadonlySet<string> {
  const { log, server } = settle(run(opening(), what));
  const pairs = log.changes.flatMap((a) =>
    log.changes.filter((b) => a !== b && concurrent(log, a, b)).map((b) => [a, b] as const),
  );
  const races = Object.entries(RACES)
    .filter(([, race]) => pairs.some(([a, b]) => race(a, b)))
    .map(([label]) => label);
  const lateOlder = pairs.some(
    (pair) =>
      sameRow(pair) &&
      pair[0].at.tick < pair[1].at.tick &&
      server.applied.indexOf(pair[0].id) > server.applied.indexOf(pair[1].id),
  );
  const tie = pairs.some((pair) => sameRow(pair) && pair[0].at.tick === pair[1].at.tick);
  return new Set([
    ...races,
    ...(lateOlder ? ['an older write reaching the server after a newer one, on one row'] : []),
    ...(tie ? ['a tie on ticks, on one row'] : []),
    ...(new Set(log.sent).size < log.sent.length ? ['a change sent twice'] : []),
  ]);
}

describe('the rooms the phones are generated into', () => {
  it('keeps the room well formed after every step, on the server and on every phone', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        what.reduce((world, happened) => {
          const next = happen(world, happened);
          const changes = [...OPENING, ...next.log.changes];
          expectWellFormed(next.server, changes);
          next.phones.forEach((each) => expectWellFormed(viewOf(each), changes));
          return next;
        }, opening());
      }),
    );
  });

  // A race the generator stops reaching is a race no property tests, and every property still
  // passes. Measured on #448, each was reached in 11% to 61% of runs; 5% of 1,000 leaves room for
  // chance and still fails a generator that stops reaching one.
  it.each([
    ...Object.keys(RACES),
    'an older write reaching the server after a newer one, on one row',
    'a tie on ticks, on one row',
    'a change sent twice',
  ])('reaches %s in at least 5% of runs', (race) => {
    // oxlint-disable-next-line property/no-random -- measures how often the generator reaches a race, over many runs, which no single replayable input can.
    const runs = fc.sample(happenings, 1000).map(reached);
    expect(runs.filter((races) => races.has(race)).length).toBeGreaterThanOrEqual(50);
  });
});
