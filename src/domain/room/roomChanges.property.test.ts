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
  type RoomChange,
  type RoomCopy,
  type RoomIntent,
  type SentChange,
  type ShownRoom,
  type SyncMessage,
  type Version,
  compact,
  emptyCopy,
  isLater,
  loadCopy,
  makeChange,
  mergeRooms,
  messageFor,
  readRoom,
  receive,
  record,
} from './roomChanges';

// Copies of one room that merge as equals: three phones, and a server that only stores and
// relays. Each phone makes changes offline, then copies sync in pairs, phone to phone as well as
// through the server, over a network that may deliver twice, cut a delivery short, or shuffle it.
// Any copy may drop its log, and then sends its whole room. A phone may reload from a copy it
// stored some steps ago, its later saves having failed, and then writes under a new id.

const PHONES = 3;
/** Copy 0 is the server; the rest are phones. */
const NAMES = ['server', 'phone-a', 'phone-b', 'phone-c'] as const;
const COPIES = NAMES.length;

type Fault = 'none' | 'twice' | 'cut' | 'shuffled';

/** What happens to the copies of a room, in turn. */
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
  | { readonly kind: 'addItem'; readonly phone: number; readonly name: string }
  | { readonly kind: 'deleteItem'; readonly phone: number; readonly which: number }
  /** Copy `to` asks copy `from` for what it lacks, over a network that may fail as `fault` says. */
  | {
      readonly kind: 'sync';
      readonly to: number;
      readonly from: number;
      readonly fault: Fault;
      readonly seed: number;
    }
  /** The copy drops its log, to save space. */
  | { readonly kind: 'compact'; readonly copy: number }
  /** The phone reloads, its last `lost` saves having failed. */
  | { readonly kind: 'reload'; readonly phone: number; readonly lost: number };

const phone = fc.nat({ max: PHONES - 1 });
// Few names, so two phones often join with the same one; blank ones make an ill-formed change.
const name = fc.oneof(
  { arbitrary: fc.constantFrom('Bob', 'bob', 'Ana', 'Zoë', '李'), weight: 9 },
  fc.constantFrom('', '   '),
);
const currencyText = fc.constantFrom('EUR', 'GBP', 'USD');
// A rate below zero makes an ill-formed change.
const rate = fc.constantFrom(0.85, 1.08, 150.5, 2, -1);
// Which person or item a change is about, from the few at the table, so phones often pick the same
// one: with any whole number, a claim and an unclaim of one pair raced in 3.5% of runs on #448.
const which = fc.nat({ max: 3 });
const copyIndex = fc.nat({ max: COPIES - 1 });

const changing = [
  fc.record({ kind: fc.constant('join' as const), phone, name }),
  fc.record({ kind: fc.constant('remove' as const), phone, which }),
  fc.record({ kind: fc.constant('rename' as const), phone, which, name }),
  // Claims weigh three times the rest, as the table's most common change; at one weight, a claim
  // and an unclaim of one pair raced in under 5% of runs on #448.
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
  fc.record({ kind: fc.constant('addItem' as const), phone, name }),
  fc.record({ kind: fc.constant('deleteItem' as const), phone, which }),
] as const;

const fault: fc.Arbitrary<Fault> = fc.oneof(
  { arbitrary: fc.constant('none' as const), weight: 3 },
  fc.constantFrom('twice' as const, 'cut' as const, 'shuffled' as const),
);
/** A sync between two different copies, either of which may be a phone or the server. */
const sync = fc
  .record({ to: copyIndex, offset: fc.nat({ max: COPIES - 2 }), fault, seed: fc.nat() })
  .map(({ to, offset, fault: failing, seed }) => ({
    kind: 'sync' as const,
    to,
    from: (to + 1 + offset) % COPIES,
    fault: failing,
    seed,
  }));
const compaction = fc.record({ kind: fc.constant('compact' as const), copy: copyIndex });
const reload = fc.record({ kind: fc.constant('reload' as const), phone, lost: fc.nat({ max: 4 }) });

/**
 * A round at the table: each phone makes a few changes without hearing the others, then copies
 * sync in pairs, and maybe one drops its log. A phone left out of the syncs stays offline into the
 * next round. Changes made in one round are concurrent, which a random walk rarely makes: measured
 * on #448, it raced a rename and a removal of one person in 0% of runs, and rounds in 22%.
 */
const round: fc.Arbitrary<readonly Happening[]> = fc
  .record({
    bursts: fc.array(fc.array(fc.oneof(...changing), { maxLength: 4 }), {
      minLength: PHONES,
      maxLength: PHONES,
    }),
    syncs: fc.array(sync, { maxLength: 6 }),
    compacted: fc.option(compaction, { freq: 3 }),
    reloaded: fc.option(reload, { freq: 2 }),
  })
  .map(({ bursts, syncs, compacted, reloaded }) => [
    ...bursts.flatMap((burst, index) => burst.map((what) => ({ ...what, phone: index }))),
    ...syncs,
    ...(compacted === null ? [] : [compacted]),
    ...(reloaded === null ? [] : [reloaded]),
  ]);
/** Rounds mostly, and sometimes a free walk of changes and syncs, for what rounds miss. */
const happenings: fc.Arbitrary<readonly Happening[]> = fc.oneof(
  { arbitrary: fc.array(round, { maxLength: 6 }).map((rounds) => rounds.flat()), weight: 3 },
  {
    arbitrary: fc.array(
      fc.oneof(
        ...changing,
        { arbitrary: sync, weight: 3 },
        { arbitrary: compaction, weight: 1 },
        { arbitrary: reload, weight: 1 },
      ),
      { maxLength: 40 },
    ),
    weight: 1,
  },
);

/** A change, with what its phone showed and held when it made it. */
type Made = { readonly change: RoomChange; readonly before: ShownRoom; readonly knew: Version };

type World = {
  readonly copies: readonly RoomCopy[];
  /** Each copy as it was after each step that changed it, the latest last. */
  readonly saves: readonly (readonly RoomCopy[])[];
  /** The id each copy writes under, new each time it loads. */
  readonly writers: readonly string[];
  readonly made: readonly Made[];
  /** The network's faults and the sync patterns a run reached, for measuring the generator. */
  readonly events: readonly string[];
};

const eur = currencyCodeSchema.decode('EUR');

function code(text: string): CurrencyCode {
  return currencyCodeSchema.decode(text);
}

/** The id the `made`th join makes: random on a real phone, so never the same twice. */
function personId(made: number): ParticipantId {
  const digits = made.toString(16).padStart(12, '0');
  return createParticipantId(() => `00000000-0000-4000-8000-${digits}`);
}

function itemId(made: number): ItemId {
  return itemIdSchema.parse(`item-${String(made)}`);
}

/**
 * A copy as it's stored between steps: written as JSON and read back, as a Convex document or
 * IndexedDB holds it, so a value JSON can't hold shows up as a difference.
 */
function stored(copy: RoomCopy): RoomCopy {
  // oxlint-disable-next-line typescript/no-unsafe-return -- stands in for storage, reading back a value written from a RoomCopy on the line itself.
  return JSON.parse(JSON.stringify(copy));
}

function copyAt(world: World, index: number): RoomCopy {
  const copy = world.copies[index];
  if (copy === undefined) throw new Error(`There is no copy ${String(index)}.`);
  return copy;
}

function withCopy(world: World, index: number, copy: RoomCopy): World {
  const saved = stored(copy);
  return {
    ...world,
    copies: world.copies.map((each, at) => (at === index ? saved : each)),
    saves: world.saves.map((each, at) => (at === index ? [...each, saved] : each)),
  };
}

function writerAt(world: World, index: number): string {
  const writer = world.writers[index];
  if (writer === undefined) throw new Error(`There is no copy ${String(index)}.`);
  return writer;
}

/**
 * `copy` once `writer` makes the change it means. One that `record` refuses, such as a blank name,
 * goes in as an app that allows it would send it, so the copies meet changes they can't read.
 */
function written(copy: RoomCopy, writer: string, intent: RoomIntent): RoomCopy {
  const recorded = record(copy, writer, intent);
  if (recorded !== null) return recorded;
  return receive(copy, { kind: 'changes', changes: [makeChange(copy.room, writer, intent)] });
}

/** `world` once copy `index` makes the change it means, if it means one. */
function make(world: World, index: number, intent: RoomIntent | null): World {
  if (intent === null) return world;
  const copy = copyAt(world, index);
  const writer = writerAt(world, index);
  const change = makeChange(copy.room, writer, intent);
  return {
    ...withCopy(world, index, written(copy, writer, intent)),
    made: [...world.made, { change, before: readRoom(copy.room), knew: copy.room.version }],
  };
}

/** Copies that have heard nothing. */
function nothingHeard(): World {
  return {
    copies: NAMES.map(() => emptyCopy()),
    saves: NAMES.map(() => [emptyCopy()]),
    writers: NAMES,
    made: [],
    events: [],
  };
}

/**
 * A room every copy has heard, with two items and three people, so phones change the same rows
 * from their first round. Starting with one item and nobody, two phones changed the same person
 * in under 1% of runs, measured on #448.
 */
function opening(): World {
  const opened = [
    { kind: 'currency', currency: eur },
    { kind: 'addItem', item: itemIdSchema.parse('fries'), name: 'Fries' },
    { kind: 'addItem', item: itemIdSchema.parse('wine'), name: 'Wine' },
    { kind: 'join', person: personId(901), name: 'Ana' },
    { kind: 'join', person: personId(902), name: 'Bob' },
    { kind: 'join', person: personId(903), name: 'Cleo' },
  ] as const satisfies readonly RoomIntent[];
  const server = opened.reduce<World>((world, intent) => make(world, 0, intent), nothingHeard());
  const heard = receive(emptyCopy(), messageFor(copyAt(server, 0), {}));
  const copies = server.copies.map((each, at) => (at === 0 ? each : stored(heard)));
  return { ...server, copies, saves: copies.map((copy) => [copy]) };
}

/** The change a phone that shows `shown` means by `what`, numbered `made`. */
function intentOf(what: Happening, shown: ShownRoom, made: number): RoomIntent | null {
  function person(n: number) {
    return shown.people[n % Math.max(shown.people.length, 1)]?.id;
  }
  function item(n: number) {
    return shown.items[n % Math.max(shown.items.length, 1)]?.id;
  }
  switch (what.kind) {
    case 'join':
      return { kind: 'join', person: personId(made), name: what.name };
    case 'addItem':
      return { kind: 'addItem', item: itemId(made), name: what.name };
    case 'rename': {
      const id = person(what.which);
      return id === undefined ? null : { kind: 'rename', person: id, name: what.name };
    }
    case 'remove': {
      const id = person(what.which);
      return id === undefined ? null : { kind: 'remove', person: id };
    }
    case 'deleteItem': {
      const id = item(what.which);
      return id === undefined ? null : { kind: 'deleteItem', item: id };
    }
    case 'claim': {
      const id = person(what.which);
      const on = item(what.item);
      return id === undefined || on === undefined
        ? null
        : { kind: 'claim', item: on, person: id, claimed: what.claimed };
    }
    case 'currency':
      return { kind: 'currency', currency: code(what.currency) };
    case 'exchange':
      return {
        kind: 'exchange',
        exchange: {
          base: shown.currency ?? eur,
          currency: code(what.currency),
          rate: what.rate,
          date: null,
        },
      };
    case 'sync':
    case 'compact':
    case 'reload':
      return null;
  }
}

/** `changes` in an order `seed` picks, one phone's changes no longer in the order it made them. */
function shuffled(changes: readonly SentChange[], seed: number): readonly SentChange[] {
  function key(index: number) {
    return (Math.imul(index + 1, 2_654_435_761) ^ seed) >>> 0;
  }
  return changes
    .map((change, index) => ({ change, key: key(index) }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ change }) => change);
}

/** What arrives of `message` over a network that fails as `fault` says. */
function deliveries(message: SyncMessage, fault: Fault, seed: number): readonly SyncMessage[] {
  if (message.kind === 'whole') return fault === 'cut' ? [] : [message];
  switch (fault) {
    case 'none':
      return [message];
    case 'twice':
      return [message, message];
    case 'cut':
      return [{ kind: 'changes', changes: message.changes.slice(0, message.changes.length / 2) }];
    case 'shuffled':
      return [{ kind: 'changes', changes: shuffled(message.changes, seed) }];
  }
}

type Sync = Extract<Happening, { readonly kind: 'sync' }>;

/** The faults and patterns one sync reached, for measuring the generator. */
function syncEvents(what: Sync, message: SyncMessage): readonly string[] {
  const changes = message.kind === 'changes' ? message.changes : [];
  const reordered =
    what.fault === 'shuffled' &&
    shuffled(changes, what.seed).some((change, index) => change !== changes[index]);
  return [
    ...(message.kind === 'whole' ? ['a whole room sent'] : []),
    ...(what.fault === 'twice' && changes.length > 0 ? ['a change delivered twice'] : []),
    ...(what.fault === 'cut' && changes.length > 1 ? ['a delivery cut short'] : []),
    ...(reordered ? ['a delivery out of order'] : []),
    ...(what.to !== 0 && what.from !== 0 ? ['two phones syncing with each other'] : []),
    ...(what.from !== 0 &&
    changes.some(({ at }) => !at.phone.startsWith(NAMES[what.from] ?? 'nobody'))
      ? ['a phone passing on another phone’s change']
      : []),
  ];
}

function syncStep(world: World, what: Sync): World {
  const message = messageFor(copyAt(world, what.from), copyAt(world, what.to).room.version);
  const received = deliveries(message, what.fault, what.seed).reduce(
    receive,
    copyAt(world, what.to),
  );
  return {
    ...withCopy(world, what.to, received),
    events: [...world.events, ...syncEvents(what, message)],
  };
}

/** Whether a copy, such as one that synced before `copy` lost its saves, holds more than it. */
function isBehind(copy: RoomCopy, lost: RoomCopy): boolean {
  return Object.keys(lost.room.version).some(
    (writer) => (copy.room.version[writer] ?? 0) < (lost.room.version[writer] ?? 0),
  );
}

function reloadStep(world: World, index: number, lost: number): World {
  const saves = world.saves[index] ?? [];
  const kept = saves.slice(0, Math.max(1, saves.length - lost));
  const copy = loadCopy(kept.at(-1));
  if (copy === null) throw new Error('The phone could not load its copy.');
  const before = copyAt(world, index);
  const reloads = world.saves[index]?.length ?? 0;
  return {
    ...world,
    copies: world.copies.map((each, at) => (at === index ? copy : each)),
    saves: world.saves.map((each, at) => (at === index ? kept : each)),
    writers: world.writers.map((writer, at) =>
      at === index
        ? `${NAMES[index] ?? 'nobody'}-${String(world.made.length)}-${String(reloads)}-${String(world.events.length)}`
        : writer,
    ),
    events: [...world.events, 'a reload', ...(isBehind(copy, before) ? ['a save lost'] : [])],
  };
}

function step(world: World, what: Happening): World {
  switch (what.kind) {
    case 'sync':
      return syncStep(world, what);
    case 'compact':
      return withCopy(world, what.copy, compact(copyAt(world, what.copy)));
    case 'reload':
      return reloadStep(world, what.phone + 1, what.lost);
    case 'join':
    case 'remove':
    case 'rename':
    case 'claim':
    case 'exchange':
    case 'currency':
    case 'addItem':
    case 'deleteItem': {
      const index = what.phone + 1;
      const shown = readRoom(copyAt(world, index).room);
      return make(world, index, intentOf(what, shown, world.made.length));
    }
  }
}

/** `world` once each of `what` happens, calling `each` with the world before and after each. */
function run(
  world: World,
  what: readonly Happening[],
  each: (before: World, after: World, happening: Happening) => void = () => undefined,
): World {
  return what.reduce((before, happening) => {
    const after = step(before, happening);
    each(before, after, happening);
    return after;
  }, world);
}

const plainSync = { kind: 'sync', fault: 'none', seed: 0 } as const;

/**
 * `world` once every copy has sent the server what it lacks, and heard back. A change lost with a
 * phone's saves before any copy heard it is no longer one that was made.
 */
function settle(world: World): World {
  const phoneCopies = NAMES.map((_, index) => index).slice(1);
  const settled = run(world, [
    ...phoneCopies.map((from) => ({ ...plainSync, to: 0, from })),
    ...phoneCopies.map((to) => ({ ...plainSync, to, from: 0 })),
  ]);
  const { version } = copyAt(settled, 0).room;
  return {
    ...settled,
    made: settled.made.filter(({ change: { at } }) => (version[at.phone] ?? 0) >= at.seq),
  };
}

/** `world` once the phones have synced with each other until each has heard all, server aside. */
function settleAmongPhones(world: World): World {
  const ring = [1, 2, 3, 1, 2, 3];
  return run(
    world,
    ring.slice(1).map((to, index) => ({ ...plainSync, to, from: ring[index] ?? 0 })),
  );
}

type ChangeOf<K extends RoomChange['kind']> = Extract<RoomChange, { readonly kind: K }>;

/** Whether the copies can read `change`, rather than hold it unread. */
function isWellFormed(change: RoomChange): boolean {
  const { unread } = receive(emptyCopy(), {
    kind: 'changes',
    changes: [{ ...change, at: { ...change.at, seq: 1 } }],
  }).room;
  return Object.keys(unread).length === 0;
}

/** The well-formed changes of one kind the copies made. */
function madeOf<K extends RoomChange['kind']>(world: World, kind: K): readonly ChangeOf<K>[] {
  return world.made
    .map(({ change }) => change)
    .filter((change): change is ChangeOf<K> => change.kind === kind)
    .filter(isWellFormed);
}

/** The latest of `changes`, or null when there are none. */
function latestOf<T extends RoomChange>(changes: readonly T[]): T | null {
  return changes.reduce<T | null>((a, b) => (a === null || isLater(b.at, a.at) ? b : a), null);
}

function settledView(world: World): ShownRoom {
  return readRoom(copyAt(world, 0).room);
}

/** Whether `a` comes before `b` in `ids`. */
function isBefore(ids: readonly string[], a: string, b: string): boolean {
  return ids.indexOf(a) < ids.indexOf(b);
}

/** Expects every two ids listed both `then` and `now` to be in the same order in each. */
function expectSameOrder(then: readonly string[], now: readonly string[]): void {
  const both = then.filter((id) => now.includes(id));
  both.forEach((a) => both.forEach((b) => expect(isBefore(now, a, b)).toBe(isBefore(then, a, b))));
}

describe('copies of a room that merge as equals', () => {
  it('reads the same on every copy once each has synced through the server', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const [first, ...rest] = settle(run(opening(), what)).copies.map(({ room }) => room);
        if (first === undefined) throw new Error('No room.');

        rest.forEach((room) => {
          expect(room).toEqual(first);
          expect(readRoom(room)).toStrictEqual(readRoom(first));
        });
      }),
    );
  });

  it('reads the same on every phone once they have synced with each other, with no server', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const [, first, ...rest] = settleAmongPhones(run(opening(), what)).copies.map(
          ({ room }) => room,
        );
        if (first === undefined) throw new Error('No room.');

        rest.forEach((room) => {
          expect(room).toEqual(first);
          expect(readRoom(room)).toStrictEqual(readRoom(first));
        });
      }),
    );
  });

  it('merges whole rooms to the same room in any order and grouping, and twice to the same', () => {
    fc.assert(
      fc.property(happenings, copyIndex, (what, pick) => {
        const rooms = run(opening(), what).copies.map(({ room }) => room);
        const [a, b, c] = [0, 1, 2].map((n) => rooms[(pick + n) % COPIES] ?? emptyCopy().room);
        if (a === undefined || b === undefined || c === undefined) throw new Error('No room.');

        expect(mergeRooms(a, b)).toEqual(mergeRooms(b, a));
        expect(readRoom(mergeRooms(a, b))).toStrictEqual(readRoom(mergeRooms(b, a)));
        expect(mergeRooms(mergeRooms(a, b), c)).toEqual(mergeRooms(a, mergeRooms(b, c)));
        expect(mergeRooms(a, a)).toEqual(a);
      }),
    );
  });

  it('gives the room a whole-room merge gives when a copy sends only the changes another lacks', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { copies } = run(opening(), what);
        copies.forEach((to) =>
          copies.forEach((from) => {
            const message = messageFor(from, to.room.version);
            if (message.kind === 'changes') {
              expect(receive(to, message).room).toEqual(mergeRooms(to.room, from.room));
            }
          }),
        );
      }),
    );
  });

  it('never changes the order of two people, or two items, a copy already lists', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        run(opening(), what, (before, after, happening) => {
          // A phone that lost its saves shows an older room, which nothing can prevent.
          if (happening.kind === 'reload') return;
          before.copies.forEach((copy, index) => {
            const then = readRoom(copy.room);
            const now = readRoom(copyAt(after, index).room);
            expectSameOrder(
              then.people.map(({ id }) => id),
              now.people.map(({ id }) => id),
            );
            expectSameOrder(
              then.items.map(({ id }) => id),
              now.items.map(({ id }) => id),
            );
          });
        });
      }),
    );
  });

  it('lists each person after everyone their phone listed when they joined', () => {
    fc.assert(
      // From nothing heard too, so several people join first, each on a phone that lists nobody.
      fc.property(happenings, fc.boolean(), (what, opened) => {
        const settled = settle(run(opened ? opening() : nothingHeard(), what));
        const listed = settledView(settled).people.map(({ id }) => id);
        settled.made.forEach(({ change, before }) => {
          if (change.kind !== 'join' || !listed.includes(change.person)) return;
          before.people
            .filter(({ id }) => listed.includes(id))
            .forEach(({ id }) => expect(isBefore(listed, id, change.person)).toBe(true));
        });
      }),
    );
  });

  it('keeps the colour each person joined with, unlike any their phone listed while under seven', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const shown = settledView(settled).people;
        settled.made.forEach(({ change, before }) => {
          if (change.kind !== 'join') return;
          const person = shown.find(({ id }) => id === change.person);
          if (person === undefined) return;

          expect(person.colourIdx).toBe(change.colour);
          if (before.people.length < 7) {
            expect(before.people.map(({ colourIdx }) => colourIdx)).not.toContain(change.colour);
          }
        });
      }),
    );
  });

  it('lists exactly the people who joined, less those removed', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const removed = new Set(madeOf(settled, 'remove').map(({ person }): string => person));
        const expected = madeOf(settled, 'join')
          .map(({ person }): string => person)
          .filter((person) => !removed.has(person));

        expect(settledView(settled).people.map(({ id }): string => id)).toStrictEqual(
          expect.arrayContaining(expected),
        );
        expect(settledView(settled).people).toHaveLength(expected.length);
      }),
    );
  });

  it('shows each person by their latest name', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const named = [...madeOf(settled, 'join'), ...madeOf(settled, 'rename')];
        settledView(settled).people.forEach(({ id, name: shown }) => {
          expect(shown).toBe(latestOf(named.filter(({ person }) => person === id))?.name);
        });
      }),
    );
  });

  it('shows each claim as the latest claim or unclaim of that pair', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const claims = madeOf(settled, 'claim');
        const shown = settledView(settled);
        shown.items.forEach((item) => {
          shown.people.forEach((person) => {
            const latest = latestOf(
              claims.filter((claim) => claim.item === item.id && claim.person === person.id),
            );
            expect(item.claimedBy.includes(person.id)).toBe(latest?.claimed ?? false);
          });
        });
      }),
    );
  });

  it('shows the latest currency, and the latest exchange only while it’s from that currency', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const settled = settle(run(opening(), what));
        const currency = latestOf(madeOf(settled, 'currency'))?.currency ?? null;
        const exchange = latestOf(madeOf(settled, 'exchange'))?.exchange ?? null;
        const shown = settledView(settled);

        expect(shown.currency).toBe(currency);
        expect(shown.exchange).toStrictEqual(exchange?.base === currency ? exchange : null);
      }),
    );
  });
});

describe('what keeps copies of a room working for as long as the room lasts', () => {
  it('keeps each copy’s log able to send every change it holds after the ones it dropped', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        run(opening(), what, (_, after) => {
          after.copies.forEach(({ room, log, compacted }) => {
            Object.entries(room.version).forEach(([writer, held]) => {
              const from = compacted[writer] ?? 0;
              const logged = log.filter(({ at }) => at.phone === writer).map(({ at }) => at.seq);

              expect(logged).toStrictEqual(
                Array.from({ length: held - from }, (_, index) => from + index + 1),
              );
            });
            log.forEach(({ at }) => expect(room.tick).toBeGreaterThanOrEqual(at.tick));
          });
        });
      }),
    );
  });

  it('sends another copy exactly the changes it lacks, and no others', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { copies } = run(opening(), what);
        copies.forEach((to) =>
          copies.forEach((from) => {
            const message = messageFor(from, to.room.version);
            if (message.kind === 'whole') return;
            const lacking = Object.entries(from.room.version).flatMap(([writer, held]) => {
              const had = to.room.version[writer] ?? 0;
              return Array.from({ length: Math.max(0, held - had) }, (_, n) => [
                writer,
                had + n + 1,
              ]);
            });
            const sent = message.changes.map(({ at }) => [at.phone, at.seq]);

            expect(sent).toHaveLength(lacking.length);
            expect(sent).toStrictEqual(expect.arrayContaining(lacking));
          }),
        );
      }),
    );
  });

  it('keeps a room’s size to its rows, however often their values are rewritten', () => {
    fc.assert(
      fc.property(happenings, fc.integer({ min: 2, max: 200 }), (what, rewrites) => {
        const start = settle(run(opening(), what));
        const [ana] = settledView(start).people;
        const [item] = settledView(start).items;
        if (ana === undefined || item === undefined) return;
        function rewrite(copy: RoomCopy, n: number): RoomCopy {
          if (ana === undefined || item === undefined) return copy;
          const renamed = written(copy, 'phone-a', {
            kind: 'rename',
            person: ana.id,
            name: `Ana ${String(n)}`,
          });
          return written(renamed, 'phone-a', {
            kind: 'claim',
            item: item.id,
            person: ana.id,
            claimed: n % 2 === 0,
          });
        }
        function size(times: number) {
          return JSON.stringify(
            Array.from({ length: times }, (_, n) => n).reduce(rewrite, copyAt(start, 1)).room,
          ).length;
        }

        // Only digits grow, by two at most in each of seven numbers: the name's, and those of the
        // ticks, sequence numbers and version. `false` is one longer than `true`.
        expect(size(rewrites) - size(1)).toBeLessThanOrEqual(15);
      }),
    );
  });
});

/** `made` as an app that doesn't know the kinds in `unknown` meets them: under other names. */
function renamed(made: readonly Made[], unknown: readonly string[]): readonly SentChange[] {
  return made.map(({ change }) =>
    unknown.includes(change.kind) ? { ...change, kind: `future-${change.kind}` } : change,
  );
}

/** What an older app stored, once a newer one that knows the kinds it didn't loads it. */
function updated(copy: RoomCopy): RoomCopy {
  const loaded = loadCopy(JSON.parse(JSON.stringify(copy).replaceAll('"future-', '"')));
  if (loaded === null) throw new Error('The newer app could not load the copy.');
  return loaded;
}

const changeKinds = [
  'join',
  'remove',
  'rename',
  'claim',
  'exchange',
  'currency',
  'addItem',
  'deleteItem',
] as const satisfies readonly RoomChange['kind'][];

describe('copies on an older app', () => {
  it('end where the rest did once updated, whichever kinds of change they couldn’t read', () => {
    fc.assert(
      fc.property(
        happenings,
        fc.subarray([...changeKinds]),
        fc.boolean(),
        (what, unknown, whole) => {
          const { made } = settle(run(opening(), what));
          const newer = receive(emptyCopy(), {
            kind: 'changes',
            changes: made.map(({ change }) => change),
          });
          const older = receive(emptyCopy(), { kind: 'changes', changes: renamed(made, unknown) });
          // Passed on as a whole room too, by an older copy that dropped its log.
          const held = whole ? receive(emptyCopy(), messageFor(compact(older), {})) : older;

          expect(held.room.version).toStrictEqual(newer.room.version);
          expect(updated(held).room).toEqual(newer.room);
          expect(readRoom(updated(held).room)).toStrictEqual(readRoom(newer.room));
        },
      ),
    );
  });
});

describe('copies that meet what no honest app sends', () => {
  it('list every item, the same everywhere, when phones add one receipt’s items in any order', () => {
    const receipt = ['a', 'b', 'c', 'd', 'e'].map((id) => itemIdSchema.parse(id));
    fc.assert(
      fc.property(
        fc.array(fc.shuffledSubarray(receipt, { minLength: 1 }), { minLength: 2, maxLength: 4 }),
        (orders) => {
          const copies = orders.map((order, index) =>
            order.reduce(
              (copy, id) =>
                written(copy, `phone-${String(index)}`, {
                  kind: 'addItem',
                  item: id,
                  name: id,
                }),
              emptyCopy(),
            ),
          );
          function gathered(from: readonly RoomCopy[]) {
            return from.reduce((all, copy) => receive(all, messageFor(copy, all.room.version)));
          }
          const listed = readRoom(gathered(copies).room).items;

          expect(new Set(listed.map(({ id }) => id))).toStrictEqual(new Set(orders.flat()));
          expect(readRoom(gathered(copies.toReversed()).room).items).toStrictEqual(listed);
        },
      ),
    );
  });

  /** `values` as they arrive, sent as JSON, which holds no `-0`. */
  function arrived(values: readonly unknown[]): readonly unknown[] {
    return values.map((value): unknown => JSON.parse(JSON.stringify(value)));
  }

  // A change with any one of its fields, or its stamp's, replaced by any JSON value.
  const broken = fc
    .record({
      field: fc.constantFrom('kind', 'person', 'name', 'after', 'colour', 'tick', 'phone', 'seq'),
      value: fc.oneof(fc.jsonValue(), fc.constantFrom(2 ** 53, 2 ** 53 - 1, 1e308, -1)),
    })
    .map(({ field, value }) => {
      const join = {
        kind: 'join',
        person: personId(77),
        name: 'Mal',
        after: personId(901),
        colour: 1,
      };
      const at = { tick: 9, phone: 'mallory', seq: 1 };
      return field in at
        ? { ...join, at: { ...at, [field]: value } }
        : { ...join, [field]: value, at };
    });

  it('take every honest change whatever else the message holds, and never throw', () => {
    fc.assert(
      fc.property(
        happenings,
        fc.array(fc.oneof(broken, fc.jsonValue()), { maxLength: 5 }),
        fc.jsonValue(),
        (what, junk, message) => {
          const copy = copyAt(run(opening(), what), 1);
          const honest = makeChange(copy.room, 'zoe', {
            kind: 'join',
            person: personId(78),
            name: 'Zoë',
          });
          const after = receive(receive(copy, message), {
            kind: 'changes',
            changes: [...arrived(junk), honest],
          });
          const claim = {
            kind: 'claim',
            item: itemIdSchema.parse('fries'),
            person: personId(78),
          } as const;
          const claimed = written(after, 'zoe', { ...claim, claimed: true });
          const unclaimed = written(claimed, 'zoe', { ...claim, claimed: false });

          expect(stored(after)).toEqual(after);
          expect(readRoom(after.room).people.map(({ id }) => id)).toContain(personId(78));
          expect(loadCopy(stored(unclaimed))).toEqual(unclaimed);
          expect(
            readRoom(unclaimed.room).items.flatMap(({ claimedBy }) => claimedBy),
          ).not.toContain(personId(78));
        },
      ),
    );
  });
});

/** What a change is about, to tell when two changes race on one row. */
function rowOf(change: RoomChange): string {
  switch (change.kind) {
    case 'join':
    case 'rename':
    case 'remove':
      return change.person;
    case 'addItem':
    case 'deleteItem':
      return change.item;
    case 'claim':
      return `${change.item}::${change.person}`;
    case 'currency':
    case 'exchange':
      return 'the exchange';
  }
}

/** Whether neither phone had applied the other's change when it made its own. */
function concurrent(a: Made, b: Made): boolean {
  return (
    (a.knew[b.change.at.phone] ?? 0) < b.change.at.seq &&
    (b.knew[a.change.at.phone] ?? 0) < a.change.at.seq
  );
}

/** The races the rules decide: two changes made at once, by their kinds, on related rows. */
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
    a.kind === 'claim' && b.kind === 'claim' && rowOf(a) === rowOf(b) && a.claimed !== b.claimed,
  'two exchanges': (a, b) => a.kind === 'exchange' && b.kind === 'exchange',
  'a currency and an exchange': (a, b) => a.kind === 'currency' && b.kind === 'exchange',
  'two joins': (a, b) => a.kind === 'join' && b.kind === 'join',
  'two items added': (a, b) => a.kind === 'addItem' && b.kind === 'addItem',
  'a tie on ticks, on one row': (a, b) => a.at.tick === b.at.tick && rowOf(a) === rowOf(b),
};

/** The races and faults a run reached. */
function reached(what: readonly Happening[]): ReadonlySet<string> {
  const world = settle(run(opening(), what));
  const pairs = world.made.flatMap((a, index) =>
    world.made.slice(index + 1).flatMap((b) => (concurrent(a, b) ? [[a, b] as const] : [])),
  );
  const races = Object.entries(RACES).flatMap(([race, is]) =>
    pairs.some(([a, b]) => is(a.change, b.change) || is(b.change, a.change)) ? [race] : [],
  );
  const illFormed = world.made.some(({ change }) => !isWellFormed(change))
    ? ['an ill-formed change']
    : [];
  return new Set([...races, ...illFormed, ...world.events]);
}

const REACHES = [
  ...Object.keys(RACES),
  'an ill-formed change',
  'a whole room sent',
  'a change delivered twice',
  'a delivery cut short',
  'a delivery out of order',
  'two phones syncing with each other',
  'a phone passing on another phone’s change',
  'a reload',
  'a save lost',
];

describe('the rooms the copies are generated into', () => {
  // A race the generator stops reaching is a race no property tests, and every property still
  // passes. 5% of 1,000 runs leaves room for chance and still fails a generator that stops
  // reaching one. One test samples for every race, since the sample takes about 2 s, and its
  // timeout leaves room for a busy machine.
  it('reach each race and fault in at least 5% of runs', { timeout: 30_000 }, () => {
    // oxlint-disable-next-line property/no-random -- measures how often the generator reaches a race, over many runs, which no single replayable input can.
    const runs = fc.sample(happenings, 1000).map(reached);
    const rare = REACHES.filter((race) => runs.filter((races) => races.has(race)).length < 50);

    expect(rare).toStrictEqual([]);
  });
});
