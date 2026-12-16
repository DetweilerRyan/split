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
  applyChange,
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

const changing = [
  fc.record({ kind: fc.constant('join' as const), phone, name }),
  fc.record({ kind: fc.constant('remove' as const), phone, which: fc.nat() }),
  fc.record({ kind: fc.constant('rename' as const), phone, which: fc.nat(), name }),
  fc.record({ kind: fc.constant('claim' as const), phone, which: fc.nat(), item: fc.nat() }),
  fc.record({ kind: fc.constant('exchange' as const), phone, currency: currencyText, rate }),
  fc.record({ kind: fc.constant('currency' as const), phone, currency: currencyText }),
  fc.record({ kind: fc.constant('addItem' as const), phone }),
  fc.record({ kind: fc.constant('deleteItem' as const), phone, which: fc.nat() }),
] as const;
const happening: fc.Arbitrary<Happening> = fc.oneof(
  ...changing,
  { arbitrary: fc.record({ kind: fc.constant('send' as const), phone }), weight: 2 },
  { arbitrary: fc.record({ kind: fc.constant('hear' as const), phone }), weight: 2 },
);
const happenings = fc.array(happening, { maxLength: 40 });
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

/** A room with one item, which every phone has heard. */
function opening(): World {
  const server = applyChange(emptyRoom(eur), {
    id: 'opening',
    at: { tick: 1, phone: 'server' },
    kind: 'addItem',
    item: fries,
    name: 'Fries',
  });
  return {
    server,
    phones: PHONE_NAMES.map((phoneName) => ({ name: phoneName, heard: server, unsent: [] })),
    log: {
      joined: [],
      removed: [],
      named: [],
      deleted: [],
      exchanges: [],
      changes: [],
      itemsAdded: 0,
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
    log: { ...world.log, ...log(at), changes: [...world.log.changes, change] },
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
      const claimed = !item.claimedBy.includes(person.id);
      return make(
        world,
        what.phone,
        { kind: 'claim', item: item.id, person: person.id, claimed },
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
      return { ...world, server: applyChanges(world.server, on.unsent) };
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
          const change = settled.log.changes.find((made) => made.id === id);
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

  it('gives no two people within seven places of each other the same colour', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { people } = readRoom(settle(run(opening(), what)).server);
        people.forEach((one, at) =>
          people.slice(at + 1, at + 7).forEach((other) => {
            expect(other.colourIdx).not.toBe(one.colourIdx);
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
