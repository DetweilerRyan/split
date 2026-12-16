import type { CurrencyCode } from '@/domain/money/currency';
import type { ItemId, ParticipantId } from '@/domain/receipt/roomSnapshot';

// Spike for replacing the room's Yjs document with merge rules of our own. No copy of a room is in
// charge: each phone's copy and the server's merge in the same way, so a phone can sync with the
// server or straight with another phone. The server only stores and relays.
//
// A room is a set of fields that each merge on their own, whatever order changes arrive in, and
// however often:
//
// - a name, a claim, the receipt's currency and the exchange keep the write with the latest stamp;
// - a removal or a deletion stays, whatever arrives before or after it;
// - a person or an item is listed after the last one the phone that added them could see, as Yjs
//   lists them, and keeps the colour it was given when it joined.
//
// Copies sync as Yjs does: each says which changes it has, as a version, and the other sends only
// what it lacks. A copy that has dropped old changes to save space sends its whole room instead,
// which merges the same way.
//
// Each change carries its phone's sequence number. A phone must never reuse one: give each tab its
// own phone id.

/**
 * When a phone made a change: one more than the highest tick it had made or read, and the phone,
 * which breaks a tie. A later stamp wins a conflict.
 */
export type Stamp = { readonly tick: number; readonly phone: string };

/** For each phone, how many of its changes a copy has applied: always its first ones, in order. */
export type Version = Readonly<Record<string, number>>;

/** A value written whole, with the stamp of the write that set it. */
type Latest<T> = { readonly value: T; readonly at: Stamp };

/** The currency a receipt is shown in, its rate, the rate's day, and the currency it's from. */
export type Exchange = {
  readonly base: CurrencyCode;
  readonly currency: CurrencyCode;
  readonly rate: number | null;
  readonly date: string | null;
};

/** What a phone means to do to the room. */
export type RoomIntent =
  | { readonly kind: 'join'; readonly person: ParticipantId; readonly name: string }
  | { readonly kind: 'rename'; readonly person: ParticipantId; readonly name: string }
  | { readonly kind: 'remove'; readonly person: ParticipantId }
  | { readonly kind: 'addItem'; readonly item: ItemId; readonly name: string }
  | { readonly kind: 'deleteItem'; readonly item: ItemId }
  | {
      readonly kind: 'claim';
      readonly item: ItemId;
      readonly person: ParticipantId;
      readonly claimed: boolean;
    }
  | { readonly kind: 'currency'; readonly currency: CurrencyCode }
  | { readonly kind: 'exchange'; readonly exchange: Exchange | null };

/** What a phone did to the room, with where it put a new person or item, and their colour. */
export type RoomChangeKind =
  | (Extract<RoomIntent, { readonly kind: 'join' }> & {
      readonly after: ParticipantId | null;
      readonly colour: number;
    })
  | (Extract<RoomIntent, { readonly kind: 'addItem' }> & { readonly after: ItemId | null })
  | Exclude<RoomIntent, { readonly kind: 'join' | 'addItem' }>;

/** One change: its phone's `seq`th, stamped when it was made. */
export type RoomChange = RoomChangeKind & { readonly seq: number; readonly at: Stamp };

/** A change of one kind. */
type ChangeOf<K extends RoomChange['kind']> = Extract<RoomChange, { readonly kind: K }>;

type Placed<Id> = { readonly at: Stamp; readonly after: Id | null };

type PersonRow = {
  readonly id: ParticipantId;
  readonly joined: (Placed<ParticipantId> & { readonly colour: number }) | null;
  readonly name: Latest<string> | null;
  readonly removed: boolean;
};

type ItemRow = {
  readonly id: ItemId;
  readonly added: (Placed<ItemId> & { readonly name: string }) | null;
  readonly deleted: boolean;
};

/** One copy of a room. Each field merges on its own; a Convex table would hold each row. */
export type Room = {
  readonly version: Version;
  /** The highest tick of any change applied, which a phone's next stamp goes past. */
  readonly tick: number;
  /** Keyed by the person's id. */
  readonly people: Readonly<Record<string, PersonRow>>;
  /** Keyed by the item's id. */
  readonly items: Readonly<Record<string, ItemRow>>;
  /** Keyed by `claimKey`. */
  readonly claims: Readonly<Record<string, Latest<boolean>>>;
  readonly currency: Latest<CurrencyCode> | null;
  readonly exchange: Latest<Exchange | null> | null;
};

/** A room no copy has heard a change for. */
export function emptyRoom(): Room {
  return {
    version: {},
    tick: 0,
    people: {},
    items: {},
    claims: {},
    currency: null,
    exchange: null,
  };
}

/** Whether `a` was made after `b`. */
export function isLater(a: Stamp, b: Stamp): boolean {
  return a.tick !== b.tick ? a.tick > b.tick : a.phone > b.phone;
}

function claimKey(item: ItemId, person: ParticipantId): string {
  return `${item}::${person}`;
}

/**
 * The later of two stamped values. Two writes share a stamp only when a phone id was reused; the
 * larger value then wins, so every copy still picks the same one.
 */
function later<T extends { readonly at: Stamp }>(a: T, b: T): T {
  if (isLater(a.at, b.at)) return a;
  if (isLater(b.at, a.at)) return b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

function either<T>(a: T | null, b: T | null, merge: (a: T, b: T) => T): T | null {
  if (a === null) return b;
  if (b === null) return a;
  return merge(a, b);
}

function mergePerson(a: PersonRow, b: PersonRow): PersonRow {
  return {
    id: a.id,
    joined: either(a.joined, b.joined, later),
    name: either(a.name, b.name, later),
    removed: a.removed || b.removed,
  };
}

function mergeItem(a: ItemRow, b: ItemRow): ItemRow {
  return { id: a.id, added: either(a.added, b.added, later), deleted: a.deleted || b.deleted };
}

function mergeRecords<V>(
  a: Readonly<Record<string, V>>,
  b: Readonly<Record<string, V>>,
  merge: (a: V, b: V) => V,
): Readonly<Record<string, V>> {
  const merged: Record<string, V> = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const mine = merged[key];
    merged[key] = mine === undefined ? value : merge(mine, value);
  }
  return merged;
}

function mergeVersions(a: Version, b: Version): Version {
  return mergeRecords(a, b, Math.max);
}

/**
 * Two copies of a room merged into one. It gives the same room in either order, and merging a
 * room it already holds changes nothing, so copies may merge with each other in any pattern.
 */
export function mergeRooms(a: Room, b: Room): Room {
  return {
    version: mergeVersions(a.version, b.version),
    tick: Math.max(a.tick, b.tick),
    people: mergeRecords(a.people, b.people, mergePerson),
    items: mergeRecords(a.items, b.items, mergeItem),
    claims: mergeRecords(a.claims, b.claims, later),
    currency: either(a.currency, b.currency, later),
    exchange: either(a.exchange, b.exchange, later),
  };
}

function withPerson(room: Room, row: Partial<PersonRow> & Pick<PersonRow, 'id'>): Room {
  const whole: PersonRow = { joined: null, name: null, removed: false, ...row };
  return { ...room, people: mergeRecords(room.people, { [row.id]: whole }, mergePerson) };
}

function withItem(room: Room, row: Partial<ItemRow> & Pick<ItemRow, 'id'>): Room {
  const whole: ItemRow = { added: null, deleted: false, ...row };
  return { ...room, items: mergeRecords(room.items, { [row.id]: whole }, mergeItem) };
}

function applyKind(room: Room, change: RoomChange): Room {
  const { at } = change;
  switch (change.kind) {
    case 'join':
      return withPerson(room, {
        id: change.person,
        joined: { at, after: change.after, colour: change.colour },
        name: { value: change.name, at },
      });
    case 'rename':
      return withPerson(room, { id: change.person, name: { value: change.name, at } });
    case 'remove':
      return withPerson(room, { id: change.person, removed: true });
    case 'addItem':
      return withItem(room, {
        id: change.item,
        added: { at, after: change.after, name: change.name },
      });
    case 'deleteItem':
      return withItem(room, { id: change.item, deleted: true });
    case 'claim':
      return {
        ...room,
        claims: mergeRecords(
          room.claims,
          { [claimKey(change.item, change.person)]: { value: change.claimed, at } },
          later,
        ),
      };
    case 'currency':
      return { ...room, currency: either(room.currency, { value: change.currency, at }, later) };
    case 'exchange':
      return { ...room, exchange: either(room.exchange, { value: change.exchange, at }, later) };
  }
}

const COLOURS = 7;
const LONGEST_NAME = 100;

function isName(name: string): boolean {
  return name.trim() !== '' && name.length <= LONGEST_NAME;
}

function isRate(rate: number | null): boolean {
  return rate === null || (Number.isFinite(rate) && rate > 0);
}

function isColour(colour: number): boolean {
  return Number.isInteger(colour) && colour >= 0 && colour < COLOURS;
}

function isJoin(change: ChangeOf<'join'>): boolean {
  return isName(change.name) && change.after !== change.person && isColour(change.colour);
}

const KINDS: ReadonlySet<string> = new Set<RoomChange['kind']>([
  'join',
  'rename',
  'remove',
  'addItem',
  'deleteItem',
  'claim',
  'currency',
  'exchange',
]);

/** Whether a change of a known kind makes sense; a change of an unknown kind never does. */
function isKindWellFormed(change: RoomChange): boolean {
  if (change.kind === 'join') return isJoin(change);
  if (change.kind === 'rename') return isName(change.name);
  if (change.kind === 'addItem') return isName(change.name) && change.after !== change.item;
  if (change.kind === 'exchange') return change.exchange === null || isRate(change.exchange.rate);
  return KINDS.has(change.kind);
}

/** Whether a change's own fields make sense, checked without the room, so every copy agrees. */
export function isWellFormed(change: RoomChange): boolean {
  const numbered = Number.isSafeInteger(change.seq) && change.seq >= 1 && change.at.tick >= 1;
  return numbered && isKindWellFormed(change);
}

/**
 * The room once `change` is applied. Each phone's changes apply in the order it made them: one
 * applied already, or one whose earlier changes haven't arrived, returns the room unchanged. A
 * change that isn't well formed counts as applied but changes nothing else.
 */
export function applyChange(room: Room, change: RoomChange): Room {
  const { phone } = change.at;
  if (change.seq !== (room.version[phone] ?? 0) + 1) return room;
  const counted: Room = {
    ...room,
    version: { ...room.version, [phone]: change.seq },
    tick: Math.max(room.tick, change.at.tick),
  };
  return isWellFormed(change) ? applyKind(counted, change) : counted;
}

/** The room once each of `changes` is applied, in turn. */
export function applyChanges(room: Room, changes: readonly RoomChange[]): Room {
  return changes.reduce(applyChange, room);
}

type Ordered<Id extends string> = {
  readonly id: Id;
  readonly at: Stamp;
  readonly after: Id | null;
};

/** Rows later-stamped first, so a stack pops the earliest first. */
function latestFirst<Row extends Ordered<string>>(rows: readonly Row[]): readonly Row[] {
  return rows.toSorted((a, b) => (isLater(a.at, b.at) ? -1 : 1));
}

/**
 * Rows in list order: each after the row it was put after, and rows put after the same one in
 * the order they were stamped. A row whose row before it hasn't arrived waits, unlisted. It
 * groups the rows once and walks them without recursion, so a long room lists in time that grows
 * with its rows, not their square, and never runs out of stack.
 */
function inOrder<Id extends string, Row extends Ordered<Id>>(rows: readonly Row[]): readonly Row[] {
  const following = Map.groupBy(rows, ({ after }) => after);
  // oxlint-disable-next-line readonly/types -- the walk pushes and pops this stack in place.
  const toVisit: Row[] = [...latestFirst(following.get(null) ?? [])];
  // oxlint-disable-next-line readonly/types -- the walk adds to this list in place.
  const listed: Row[] = [];
  for (let row = toVisit.pop(); row !== undefined; row = toVisit.pop()) {
    listed.push(row);
    toVisit.push(...latestFirst(following.get(row.id) ?? []));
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
      added === null ? [] : [{ id, at: added.at, after: added.after, name: added.name, deleted }],
    ),
  );
}

/** The colour fewest people in `room` show, the lowest on a tie. */
function freshColour(room: Room): number {
  const counts = Array.from({ length: COLOURS }, () => 0);
  for (const { colourIdx } of readRoom(room).people)
    counts[colourIdx] = (counts[colourIdx] ?? 0) + 1;
  return counts.indexOf(Math.min(...counts));
}

/** What `intent` does to `room`, putting a new person or item after the last it lists. */
function placed(room: Room, intent: RoomIntent): RoomChangeKind {
  if (intent.kind === 'join') {
    return { ...intent, after: peopleInOrder(room).at(-1)?.id ?? null, colour: freshColour(room) };
  }
  if (intent.kind === 'addItem') {
    return { ...intent, after: itemsInOrder(room).at(-1)?.id ?? null };
  }
  return intent;
}

/**
 * The change `phone` makes to its copy `room`, which it must apply next: its next in sequence,
 * stamped past every tick it has read.
 */
export function makeChange(room: Room, phone: string, intent: RoomIntent): RoomChange {
  return {
    ...placed(room, intent),
    seq: (room.version[phone] ?? 0) + 1,
    at: { tick: room.tick + 1, phone },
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
  readonly currency: CurrencyCode | null;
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
        .filter((person) => room.claims[claimKey(item.id, person)]?.value === true),
    })),
    currency,
    exchange: exchange?.base === currency ? exchange : null,
  };
}

/**
 * One copy of a room, on a phone or the server: the room, and the changes it can still send on.
 * `compacted` says which changes it has dropped from `log` to save space.
 */
export type RoomCopy = {
  readonly room: Room;
  readonly log: readonly RoomChange[];
  readonly compacted: Version;
};

export function emptyCopy(): RoomCopy {
  return { room: emptyRoom(), log: [], compacted: {} };
}

/** `copy` once its phone, `phone`, has made and applied the change it means. */
export function record(copy: RoomCopy, phone: string, intent: RoomIntent): RoomCopy {
  const change = makeChange(copy.room, phone, intent);
  return { ...copy, room: applyChange(copy.room, change), log: [...copy.log, change] };
}

/** What one copy sends another: the changes it lacks, or the whole room when they're dropped. */
export type SyncMessage =
  | { readonly kind: 'changes'; readonly changes: readonly RoomChange[] }
  | { readonly kind: 'whole'; readonly room: Room };

/** What `copy` sends a copy whose version is `theirs`. */
export function messageFor(copy: RoomCopy, theirs: Version): SyncMessage {
  const dropped = Object.entries(copy.compacted).some(([phone, n]) => (theirs[phone] ?? 0) < n);
  if (dropped) return { kind: 'whole', room: copy.room };
  return {
    kind: 'changes',
    changes: copy.log.filter((change) => change.seq > (theirs[change.at.phone] ?? 0)),
  };
}

function receiveChanges(copy: RoomCopy, changes: readonly RoomChange[]): RoomCopy {
  return changes.reduce<RoomCopy>((now, change) => {
    const room = applyChange(now.room, change);
    return room === now.room ? now : { ...now, room, log: [...now.log, change] };
  }, copy);
}

/**
 * `copy` once it has merged a whole room. Where the whole room held a phone's changes this copy
 * lacked, its log can no longer send that phone's changes one by one, so it drops them.
 */
function receiveWhole(copy: RoomCopy, room: Room): RoomCopy {
  const merged = mergeRooms(copy.room, room);
  const compacted = Object.fromEntries(
    Object.entries(merged.version).map(([phone, n]) => [
      phone,
      n > (copy.room.version[phone] ?? 0) ? n : (copy.compacted[phone] ?? 0),
    ]),
  );
  return {
    room: merged,
    log: copy.log.filter((change) => change.seq > (compacted[change.at.phone] ?? 0)),
    compacted,
  };
}

/** `copy` once it has received `message` from another copy. */
export function receive(copy: RoomCopy, message: SyncMessage): RoomCopy {
  return message.kind === 'changes'
    ? receiveChanges(copy, message.changes)
    : receiveWhole(copy, message.room);
}

/** `copy` with its log dropped, to save space. It sends its whole room from then on. */
export function compact(copy: RoomCopy): RoomCopy {
  return { room: copy.room, log: [], compacted: copy.room.version };
}
