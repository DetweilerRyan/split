import { z } from 'zod';

import { rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import {
  type ItemId,
  type ParticipantId,
  itemIdSchema,
  participantIdSchema,
} from '@/domain/receipt/roomSnapshot';

// A room as copies that merge as equals, on each phone and the server, synced by what each lacks.
// roomChanges.readme.md says how to use it, how each field merges, and the rules for callers.

const COLOURS = 7;
const LONGEST_NAME = 100;

/**
 * The shape of a whole room. Raise it when a room can hold something this one can't, so a copy on
 * an older app leaves a newer room alone rather than dropping what it doesn't know.
 */
const ROOM_FORMAT = 1;

// Letters, digits, `_` and `-`, and never `__proto__`, which a record can't hold as a key.
const phoneIdSchema = z.string().regex(/^[A-Za-z0-9][\w-]{0,63}$/);

const stampFields = { tick: z.int().min(1), phone: phoneIdSchema, seq: z.int().min(1) };

/**
 * When a phone made a change: one more than the highest tick it had made or read, the phone, and
 * which of the phone's changes it is. A later stamp wins a conflict. Phone and `seq` name the
 * change.
 */
const stampSchema = z.strictObject(stampFields).readonly();
export type Stamp = z.infer<typeof stampSchema>;

const versionSchema = z.record(phoneIdSchema, z.int().min(1)).readonly();
/** For each phone, how many of its changes a copy holds: always its first ones, in order. */
export type Version = z.infer<typeof versionSchema>;

const nameSchema = z
  .string()
  .max(LONGEST_NAME)
  .refine((name) => name.trim() !== '');
const colourSchema = z
  .int()
  .min(0)
  .max(COLOURS - 1);

const exchangeSchema = z
  .strictObject({
    base: currencyCodeSchema,
    currency: currencyCodeSchema,
    rate: z
      .number()
      .refine((rate) => rateSchema.safeDecode(rate).success)
      .nullable(),
    date: z
      .string()
      .refine((date) => rateDateSchema.safeDecode(date).success)
      .nullable(),
  })
  .readonly();
/** The currency a receipt is shown in, its rate, the rate's day, and the currency it's from. */
export type Exchange = z.infer<typeof exchangeSchema>;

/**
 * A change as it travels and is stored, whatever app made it. Every app, old or new, must read
 * this much the same way, so it never changes.
 */
const sentChangeSchema = z.looseObject({ at: z.looseObject(stampFields).readonly() }).readonly();
export type SentChange = z.infer<typeof sentChangeSchema>;

/**
 * A change this app can read. Each kind is strict: one field this app doesn't know leaves the
 * whole change unread, for a newer app to read, rather than half applied.
 */
const roomChangeSchema = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('join'),
      person: participantIdSchema,
      name: nameSchema,
      /** The last person the phone listed. */
      after: participantIdSchema.nullable(),
      colour: colourSchema,
      at: stampSchema,
    })
    .readonly(),
  z
    .strictObject({
      kind: z.literal('rename'),
      person: participantIdSchema,
      name: nameSchema,
      at: stampSchema,
    })
    .readonly(),
  z
    .strictObject({ kind: z.literal('remove'), person: participantIdSchema, at: stampSchema })
    .readonly(),
  z
    .strictObject({
      kind: z.literal('addItem'),
      item: itemIdSchema,
      name: nameSchema,
      /** The last item the phone listed. */
      after: itemIdSchema.nullable(),
      at: stampSchema,
    })
    .readonly(),
  z.strictObject({ kind: z.literal('deleteItem'), item: itemIdSchema, at: stampSchema }).readonly(),
  z
    .strictObject({
      kind: z.literal('claim'),
      item: itemIdSchema,
      person: participantIdSchema,
      claimed: z.boolean(),
      at: stampSchema,
    })
    .readonly(),
  z
    .strictObject({ kind: z.literal('currency'), currency: currencyCodeSchema, at: stampSchema })
    .readonly(),
  z
    .strictObject({
      kind: z.literal('exchange'),
      exchange: exchangeSchema.nullable(),
      at: stampSchema,
    })
    .readonly(),
]);

/** One change a phone made, with where it put a new person or item, and their colour. */
export type RoomChange = z.infer<typeof roomChangeSchema>;

type Without<Change, Key extends PropertyKey> = Change extends unknown
  ? Readonly<Omit<Change, Key>>
  : never;

/** What a change did, without when. */
export type RoomChangeKind = Without<RoomChange, 'at'>;

/** What a phone means to do to the room. */
export type RoomIntent = Without<RoomChange, 'at' | 'after' | 'colour'>;

const personRowSchema = z
  .strictObject({
    id: participantIdSchema,
    joined: z
      .strictObject({
        at: stampSchema,
        after: participantIdSchema.nullable(),
        colour: colourSchema,
      })
      .readonly()
      .nullable(),
    /** Null before a name arrives, and once they're removed. */
    name: z.strictObject({ value: nameSchema, at: stampSchema }).readonly().nullable(),
    removed: z.boolean(),
  })
  .readonly();
type PersonRow = z.infer<typeof personRowSchema>;

const itemRowSchema = z
  .strictObject({
    id: itemIdSchema,
    added: z
      .strictObject({
        at: stampSchema,
        after: itemIdSchema.nullable(),
        /** Null once the item is deleted. */
        name: nameSchema.nullable(),
      })
      .readonly()
      .nullable(),
    deleted: z.boolean(),
  })
  .readonly();
type ItemRow = z.infer<typeof itemRowSchema>;

const claimRowSchema = z
  .strictObject({
    item: itemIdSchema,
    person: participantIdSchema,
    claimed: z.boolean(),
    at: stampSchema,
  })
  .readonly();
type ClaimRow = z.infer<typeof claimRowSchema>;

const roomSchema = z
  .strictObject({
    format: z.literal(ROOM_FORMAT),
    version: versionSchema,
    /** The highest tick of any change held, which a phone's next stamp goes past. */
    tick: z.int().min(0),
    /** Keyed by the person's id. */
    people: z.record(z.string(), personRowSchema).readonly(),
    /** Keyed by `itemKey`. */
    items: z.record(z.string(), itemRowSchema).readonly(),
    /** Keyed by `claimKey`. */
    claims: z.record(z.string(), claimRowSchema).readonly(),
    currency: z.strictObject({ value: currencyCodeSchema, at: stampSchema }).readonly().nullable(),
    exchange: z
      .strictObject({ value: exchangeSchema.nullable(), at: stampSchema })
      .readonly()
      .nullable(),
    /** Changes this app can't read, as they came, for a newer app to apply. Keyed by `changeKey`. */
    unread: z.record(z.string(), sentChangeSchema).readonly(),
  })
  .readonly();
/** One copy of a room. Each field merges on its own; a Convex table would hold each row. */
export type Room = z.infer<typeof roomSchema>;

/** A room no copy has heard a change for. */
export function emptyRoom(): Room {
  return {
    format: ROOM_FORMAT,
    version: {},
    tick: 0,
    people: {},
    items: {},
    claims: {},
    currency: null,
    exchange: null,
    unread: {},
  };
}

// The prefix keeps an item called `__proto__` or `constructor` an ordinary key.
function itemKey(item: ItemId): string {
  return `item:${item}`;
}

function claimKey({ item, person }: Pick<ClaimRow, 'item' | 'person'>): string {
  return `${item}::${person}`;
}

function changeKey({ at }: SentChange): string {
  return `${at.phone}:${String(at.seq)}`;
}

/** How many of `phone`'s changes a copy at `version` holds. */
function heldFrom(version: Version, phone: string): number {
  return Object.hasOwn(version, phone) ? (version[phone] ?? 0) : 0;
}

/** Whether `a` was made after `b`. */
export function isLater(a: Stamp, b: Stamp): boolean {
  if (a.tick !== b.tick) return a.tick > b.tick;
  return a.phone !== b.phone ? a.phone > b.phone : a.seq > b.seq;
}

/** `value` as JSON with each object's keys sorted, so storage that reorders keys changes nothing. */
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_, part: unknown) =>
    typeof part === 'object' && part !== null && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

/**
 * The later of two stamped values. Two different values share a stamp only when a phone's id was
 * reused; the larger then wins, so merging whole rooms still gives one answer in either order.
 */
function later<T extends { readonly at: Stamp }>(a: T, b: T): T {
  if (isLater(a.at, b.at)) return a;
  if (isLater(b.at, a.at)) return b;
  return sortedJson(a) >= sortedJson(b) ? a : b;
}

/**
 * The earlier of two stamped values. A row added twice keeps its first place, so each row stays
 * after one stamped before it, and rows can't end up after each other in a ring.
 */
function earlier<T extends { readonly at: Stamp }>(a: T, b: T): T {
  return later(a, b) === a ? b : a;
}

function either<T>(a: T | null, b: T | null, merge: (a: T, b: T) => T): T | null {
  if (a === null) return b;
  if (b === null) return a;
  return merge(a, b);
}

function mergePerson(a: PersonRow, b: PersonRow): PersonRow {
  return {
    id: a.id,
    joined: either(a.joined, b.joined, earlier),
    name: either(a.name, b.name, later),
    removed: a.removed || b.removed,
  };
}

function mergeItem(a: ItemRow, b: ItemRow): ItemRow {
  return { id: a.id, added: either(a.added, b.added, earlier), deleted: a.deleted || b.deleted };
}

/** Every table's rows in one, with rows that share a key merged by `merge`. */
function mergeTables<Row>(
  tables: readonly Readonly<Record<string, Row>>[],
  keyOf: (row: Row) => string,
  merge: (a: Row, b: Row) => Row,
): ReadonlyMap<string, Row> {
  const merged = new Map<string, Row>();
  for (const row of tables.flatMap((table) => Object.values(table))) {
    const key = keyOf(row);
    const mine = merged.get(key);
    merged.set(key, mine === undefined ? row : merge(mine, row));
  }
  return merged;
}

function mergeVersions(versions: readonly Version[]): Version {
  const merged = new Map<string, number>();
  for (const [phone, held] of versions.flatMap((version) => Object.entries(version))) {
    merged.set(phone, Math.max(held, merged.get(phone) ?? 0));
  }
  return Object.fromEntries(merged);
}

function withoutRemovedName(row: PersonRow): PersonRow {
  return row.removed ? { ...row, name: null } : row;
}

function withoutDeletedName(row: ItemRow): ItemRow {
  return row.deleted && row.added !== null ? { ...row, added: { ...row.added, name: null } } : row;
}

function mapRows<Row>(
  rows: ReadonlyMap<string, Row>,
  change: (row: Row) => Row,
): Readonly<Record<string, Row>> {
  return Object.fromEntries([...rows].map(([key, row]) => [key, change(row)]));
}

/**
 * `rooms` merged field by field. It drops what a removal or a deletion hides: those never clear,
 * so a copy that drops it early and one that drops it late end the same.
 */
function mergeFields(rooms: readonly Room[]): Room {
  const people = mergeTables(
    rooms.map((room) => room.people),
    ({ id }) => id,
    mergePerson,
  );
  const items = mergeTables(
    rooms.map((room) => room.items),
    ({ id }) => itemKey(id),
    mergeItem,
  );
  const claims = mergeTables(
    rooms.map((room) => room.claims),
    claimKey,
    later,
  );
  return {
    format: ROOM_FORMAT,
    version: mergeVersions(rooms.map((room) => room.version)),
    tick: rooms.reduce((tick, room) => Math.max(tick, room.tick), 0),
    people: mapRows(people, withoutRemovedName),
    items: mapRows(items, withoutDeletedName),
    claims: Object.fromEntries(
      [...claims].filter(
        ([, { item, person }]) =>
          people.get(person)?.removed !== true && items.get(itemKey(item))?.deleted !== true,
      ),
    ),
    currency: rooms.reduce<Room['currency']>((a, b) => either(a, b.currency, later), null),
    exchange: rooms.reduce<Room['exchange']>((a, b) => either(a, b.exchange, later), null),
    unread: Object.fromEntries(
      mergeTables(
        rooms.map((room) => room.unread),
        changeKey,
        later,
      ),
    ),
  };
}

/** `change` as this app reads it, or null when it can't: its kind, a field or a value is unknown. */
function readChange(change: SentChange): RoomChange | null {
  return roomChangeSchema.safeParse(change).data ?? null;
}

function personRow(row: Partial<PersonRow> & Pick<PersonRow, 'id'>): Pick<Room, 'people'> {
  return { people: { [row.id]: { joined: null, name: null, removed: false, ...row } } };
}

function itemRow(row: Partial<ItemRow> & Pick<ItemRow, 'id'>): Pick<Room, 'items'> {
  return { items: { [itemKey(row.id)]: { added: null, deleted: false, ...row } } };
}

/** The rows `change` writes. */
function rowsOf(change: RoomChange): Partial<Room> {
  const { at } = change;
  switch (change.kind) {
    case 'join':
      return personRow({
        id: change.person,
        joined: { at, after: change.after, colour: change.colour },
        name: { value: change.name, at },
      });
    case 'rename':
      return personRow({ id: change.person, name: { value: change.name, at } });
    case 'remove':
      return personRow({ id: change.person, removed: true });
    case 'addItem':
      return itemRow({ id: change.item, added: { at, after: change.after, name: change.name } });
    case 'deleteItem':
      return itemRow({ id: change.item, deleted: true });
    case 'claim': {
      const { item, person, claimed } = change;
      return { claims: { [claimKey(change)]: { item, person, claimed, at } } };
    }
    case 'currency':
      return { currency: { value: change.currency, at } };
    case 'exchange':
      return { exchange: { value: change.exchange, at } };
  }
}

/** A room holding one change and nothing else, so applying a change is a merge like any other. */
function roomOf(change: SentChange): Room {
  const read = readChange(change);
  const { tick, phone, seq } = change.at;
  return {
    ...emptyRoom(),
    version: { [phone]: seq },
    tick,
    ...(read === null ? { unread: { [changeKey(change)]: change } } : rowsOf(read)),
  };
}

/**
 * `rooms` merged, with every change held unread that this app can read now applied. A change
 * merges the same whenever it's applied, so a copy that applies it late ends where the rest did.
 */
function mergeAll(rooms: readonly Room[]): Room {
  const merged = mergeFields(rooms);
  const held = Object.entries(merged.unread);
  const unread = held.filter(([, change]) => readChange(change) === null);
  if (unread.length === held.length) return merged;
  return mergeFields([
    { ...merged, unread: Object.fromEntries(unread) },
    ...held.map(([, change]) => roomOf(change)),
  ]);
}

/**
 * Two copies of a room merged into one. It gives the same room in either order, and merging a
 * room it already holds changes nothing, so copies may merge with each other in any pattern.
 */
export function mergeRooms(a: Room, b: Room): Room {
  return mergeAll([a, b]);
}

/**
 * Those of `changes` a copy at `version` takes, in turn: each the next of its phone's. It leaves
 * out one it holds already, one whose earlier changes haven't arrived, and anything that isn't a
 * change.
 */
function nextChanges(version: Version, changes: readonly unknown[]): readonly SentChange[] {
  const held = new Map(Object.entries(version));
  return changes.flatMap((value) => {
    const change = sentChangeSchema.safeParse(value).data;
    if (change === undefined) return [];
    const { phone, seq } = change.at;
    if (seq !== (held.get(phone) ?? 0) + 1) return [];
    held.set(phone, seq);
    return [change];
  });
}

/**
 * The room once it takes each of `changes`, in turn. Each phone's apply in the order it made
 * them, so one whose earlier changes haven't arrived is left for the next sync to bring.
 */
export function applyChanges(room: Room, changes: readonly unknown[]): Room {
  const taken = nextChanges(room.version, changes);
  return taken.length === 0 ? room : mergeAll([room, ...taken.map(roomOf)]);
}

type Ordered<Id extends string> = {
  readonly id: Id;
  readonly at: Stamp;
  readonly after: Id | null;
};

/** Rows later-stamped first, so a stack pops the earliest first. A shared stamp goes by id. */
function latestFirst<Row extends Ordered<string>>(rows: readonly Row[]): readonly Row[] {
  return rows.toSorted((a, b) => {
    if (isLater(a.at, b.at)) return -1;
    if (isLater(b.at, a.at)) return 1;
    return a.id > b.id ? -1 : 1;
  });
}

/**
 * Rows in list order: each after the row it was put after, and rows put after the same one in
 * the order they were stamped. A row whose row before it hasn't arrived waits, unlisted. One put
 * after a row stamped later, which no honest phone does, goes first, so no ring of rows can hide
 * the rest. It groups the rows once and walks them without recursion, so a long room lists in
 * time that grows with its rows, not their square, and never runs out of stack.
 */
function inOrder<Id extends string, Row extends Ordered<Id>>(rows: readonly Row[]): readonly Row[] {
  const stamps = new Map<string | null, Stamp>(rows.map(({ id, at }) => [id, at]));
  const following = Map.groupBy(rows, ({ at, after }) => {
    const before = stamps.get(after);
    return before === undefined || isLater(at, before) ? after : null;
  });
  // oxlint-disable-next-line readonly/types -- the walk pushes and pops this stack in place.
  const toVisit: Row[] = [...latestFirst(following.get(null) ?? [])];
  // oxlint-disable-next-line readonly/types -- the walk adds to this list in place.
  const listed: Row[] = [];
  for (let row = toVisit.pop(); row !== undefined; row = toVisit.pop()) {
    listed.push(row);
    for (const next of latestFirst(following.get(row.id) ?? [])) toVisit.push(next);
  }
  return listed;
}

/** Everyone who joined, removed or not, in list order. */
function peopleInOrder(room: Room) {
  return inOrder(
    Object.values(room.people).flatMap(({ id, joined, name, removed }) =>
      joined === null
        ? []
        : [{ id, at: joined.at, after: joined.after, colour: joined.colour, name, removed }],
    ),
  );
}

/** Every item added, deleted or not, in list order. */
function itemsInOrder(room: Room) {
  return inOrder(
    Object.values(room.items).flatMap(({ id, added, deleted }) =>
      added === null
        ? []
        : [{ id, at: added.at, after: added.after, name: added.name ?? '', deleted }],
    ),
  );
}

/** A whole number from `text`, the same on every copy: its 32-bit FNV-1a hash. */
function hashOf(text: string): number {
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01_00_01_93) >>> 0;
  }
  return hash;
}

/**
 * The colour fewest people in `room` show. A tie goes by `person`'s id, so two people who join
 * at once on phones that list the same people usually get different colours.
 */
function freshColour(room: Room, person: ParticipantId): number {
  const counts = Array.from({ length: COLOURS }, () => 0);
  for (const { colourIdx } of readRoom(room).people)
    counts[colourIdx] = (counts[colourIdx] ?? 0) + 1;
  const fewest = Math.min(...counts);
  const unused = counts.flatMap((count, colour) => (count === fewest ? [colour] : []));
  return unused[hashOf(person) % unused.length] ?? 0;
}

/** What `intent` does to `room`, putting a new person or item after the last it lists. */
function placed(room: Room, intent: RoomIntent): RoomChangeKind {
  if (intent.kind === 'join') {
    return {
      ...intent,
      after: peopleInOrder(room).at(-1)?.id ?? null,
      colour: freshColour(room, intent.person),
    };
  }
  if (intent.kind === 'addItem') {
    return { ...intent, after: itemsInOrder(room).at(-1)?.id ?? null };
  }
  return intent;
}

/**
 * The change `phone` makes to its copy `room`: its next in sequence, stamped past every tick the
 * copy holds. At the highest tick a number holds, which only a hostile phone reaches, stamps go
 * by phone and sequence alone.
 */
export function makeChange(room: Room, phone: string, intent: RoomIntent): RoomChange {
  return {
    ...placed(room, intent),
    at: {
      tick: Math.min(room.tick + 1, Number.MAX_SAFE_INTEGER),
      phone,
      seq: heldFrom(room.version, phone) + 1,
    },
  };
}

/** A person as a phone shows them, in the colour they were given when they joined. */
export type ShownPerson = {
  readonly id: ParticipantId;
  readonly name: string;
  readonly colourIdx: number;
};

export type ShownItem = {
  readonly id: ItemId;
  readonly name: string;
  readonly claimedBy: readonly ParticipantId[];
};

export type ShownRoom = {
  readonly people: readonly ShownPerson[];
  readonly items: readonly ShownItem[];
  /** Null until a copy hears the room's currency. */
  readonly currency: Exchange['base'] | null;
  /** The exchange, only while it's from the receipt's currency. */
  readonly exchange: Exchange | null;
};

/** What a phone shows of `room`. Claims by someone removed, or on a deleted item, don't show. */
export function readRoom(room: Room): ShownRoom {
  const people = peopleInOrder(room)
    .filter(({ removed }) => !removed)
    .map(({ id, name, colour }) => ({ id, name: name?.value ?? '', colourIdx: colour }));
  const items = itemsInOrder(room)
    .filter(({ deleted }) => !deleted)
    .map(({ id, name }) => ({ id, name }));
  const currency = room.currency?.value ?? null;
  const exchange = room.exchange?.value;
  return {
    people,
    items: items.map((item) => ({
      ...item,
      claimedBy: people
        .map(({ id }) => id)
        .filter((person) => room.claims[claimKey({ item: item.id, person })]?.claimed === true),
    })),
    currency,
    exchange: exchange?.base === currency ? exchange : null,
  };
}

const roomCopySchema = z
  .strictObject({
    room: roomSchema,
    log: z.array(sentChangeSchema).readonly(),
    compacted: versionSchema,
  })
  .readonly();
/**
 * One copy of a room, on a phone or the server: the room, and the changes it can still send on.
 * `compacted` says which changes it has dropped from `log` to save space.
 */
export type RoomCopy = z.infer<typeof roomCopySchema>;

export function emptyCopy(): RoomCopy {
  return { room: emptyRoom(), log: [], compacted: {} };
}

/**
 * The copy in `stored`, as any version of the app stored it, with the changes that app couldn't
 * read applied. Null when this app can't read it, such as one a newer app stored: leave it stored.
 */
export function loadCopy(stored: unknown): RoomCopy | null {
  const copy = roomCopySchema.safeParse(stored).data;
  return copy === undefined ? null : { ...copy, room: mergeAll([copy.room]) };
}

function receiveChanges(copy: RoomCopy, changes: readonly unknown[]): RoomCopy {
  const taken = nextChanges(copy.room.version, changes);
  if (taken.length === 0) return copy;
  return {
    ...copy,
    room: mergeAll([copy.room, ...taken.map(roomOf)]),
    log: [...copy.log, ...taken],
  };
}

/** Whether `intent` adds a person or an item whose id the room already holds. */
function isAddedAgain(room: Room, intent: RoomIntent): boolean {
  if (intent.kind === 'join') return Object.hasOwn(room.people, intent.person);
  return intent.kind === 'addItem' && Object.hasOwn(room.items, itemKey(intent.item));
}

/**
 * `copy` once `phone` has made and applied the change it means. Null, and nothing recorded, when
 * no copy could read the change, such as a blank name, or when it adds an id the room has held.
 */
export function record(copy: RoomCopy, phone: string, intent: RoomIntent): RoomCopy | null {
  const change = makeChange(copy.room, phone, intent);
  const refused = isAddedAgain(copy.room, intent) || readChange(change) === null;
  return refused ? null : receiveChanges(copy, [change]);
}

const syncMessageSchema = z.discriminatedUnion('kind', [
  // Each change is read on its own, so one bad one never holds up the rest.
  z
    .strictObject({ kind: z.literal('changes'), changes: z.array(z.unknown()).readonly() })
    .readonly(),
  z.strictObject({ kind: z.literal('whole'), room: roomSchema }).readonly(),
]);

/** What one copy sends another: the changes it lacks, or the whole room when they're dropped. */
export type SyncMessage =
  | { readonly kind: 'changes'; readonly changes: readonly SentChange[] }
  | { readonly kind: 'whole'; readonly room: Room };

/** The version in `value`, such as one another copy sent, or null when this app can't read it. */
export function readVersion(value: unknown): Version | null {
  return versionSchema.safeParse(value).data ?? null;
}

/** A run of one phone's changes: those numbered past `after`, up to and including `upTo`. */
export type ChangeRun = { readonly phone: string; readonly after: number; readonly upTo: number };

/**
 * The changes a copy at `version` holds that one at `theirs` lacks, as a run for each phone; none
 * when it lacks nothing. A version it can't read counts as holding none.
 */
export function missing(version: Version, theirs: unknown): readonly ChangeRun[] {
  const held = readVersion(theirs) ?? {};
  return Object.entries(version).flatMap(([phone, upTo]) => {
    const after = heldFrom(held, phone);
    return after < upTo ? [{ phone, after, upTo }] : [];
  });
}

/** What `copy` sends a copy whose version is `theirs`; one it can't read counts as holding none. */
export function messageFor(copy: RoomCopy, theirs: unknown): SyncMessage {
  const version = readVersion(theirs) ?? {};
  const dropped = missing(copy.compacted, version).length > 0;
  if (dropped) return { kind: 'whole', room: copy.room };
  return {
    kind: 'changes',
    changes: copy.log.filter(({ at }) => at.seq > heldFrom(version, at.phone)),
  };
}

/**
 * Whether this app can read `message`. One it can't is from a newer app, or broken, and
 * `receive` leaves the copy as it was, claiming nothing: the phone must update to catch up.
 */
export function isReadable(message: unknown): boolean {
  return syncMessageSchema.safeParse(message).success;
}

/**
 * `copy` once it has merged a whole room. Where the whole room held a phone's changes this copy
 * lacked, its log can no longer send that phone's changes one by one, so it drops them.
 */
function receiveWhole(copy: RoomCopy, room: Room): RoomCopy {
  const merged = mergeRooms(copy.room, room);
  const compacted = Object.fromEntries(
    Object.entries(merged.version).flatMap(([phone, held]) => {
      const dropped =
        held > heldFrom(copy.room.version, phone) ? held : heldFrom(copy.compacted, phone);
      return dropped === 0 ? [] : [[phone, dropped]];
    }),
  );
  return {
    room: merged,
    log: copy.log.filter(({ at }) => at.seq > heldFrom(compacted, at.phone)),
    compacted,
  };
}

/** `copy` once it has received `message` from another copy, whatever that copy sent. */
export function receive(copy: RoomCopy, message: unknown): RoomCopy {
  const read = syncMessageSchema.safeParse(message).data;
  if (read === undefined) return copy;
  return read.kind === 'changes'
    ? receiveChanges(copy, read.changes)
    : receiveWhole(copy, read.room);
}

/** `copy` with its log dropped, to save space. It sends its whole room from then on. */
export function compact(copy: RoomCopy): RoomCopy {
  return { room: copy.room, log: [], compacted: copy.room.version };
}
