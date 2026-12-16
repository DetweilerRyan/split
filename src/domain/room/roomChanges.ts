import type { CurrencyCode } from '@/domain/money/currency';
import type { ItemId, ParticipantId } from '@/domain/receipt/roomSnapshot';

// Spike for replacing the room's Yjs document with changes a server puts in order, such as a
// Convex mutation. Each phone keeps the changes it made until the server has them, and reads the
// room as the server last sent it with those changes applied on top, through the same `applyChange`
// the server runs. Unlike Yjs, the merge rules are this module's own:
//
// - the server places each person and item when it first hears of them, so nobody it already lists
//   ever moves, even after a join made offline;
// - a name, a claim, the receipt's currency and the exchange keep the write with the latest stamp,
//   whatever order the writes reach the server in;
// - a removal or a deletion stays, whatever reaches the server before or after it;
// - a change the server already has changes nothing, so a phone may send it again.
//
// It assumes the server hears each phone's changes in the order the phone made them, and that a
// phone hears of a person or an item only from the server, after the server has it. A change about
// someone or something the server hasn't heard of is skipped.

/**
 * When a phone made a change: one more than the highest tick it had made or read, and the phone,
 * which breaks a tie. A later stamp wins a conflict.
 */
export type Stamp = { readonly tick: number; readonly phone: string };

/** A value written whole, with the stamp of the write that set it. */
type Latest<T> = { readonly value: T; readonly at: Stamp };

/** The currency a receipt is shown in, its rate, the rate's day, and the currency it's from. */
export type Exchange = {
  readonly base: CurrencyCode;
  readonly currency: CurrencyCode;
  readonly rate: number | null;
  readonly date: string | null;
};

/** What a phone did to the room. */
export type RoomChangeKind =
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

/** One change, with an id no other change has, so the server applies it once. */
export type RoomChange = RoomChangeKind & { readonly id: string; readonly at: Stamp };

type PersonRow = {
  readonly id: ParticipantId;
  readonly place: number;
  readonly name: Latest<string>;
  readonly removed: boolean;
};

type ItemRow = {
  readonly id: ItemId;
  readonly place: number;
  readonly name: string;
  readonly deleted: boolean;
};

/** The room as the server keeps it: each a table a Convex mutation would read and write. */
export type Room = {
  /** The id of every change applied. */
  readonly applied: readonly string[];
  /** The highest tick of any change applied, which a phone's next stamp goes past. */
  readonly tick: number;
  /** The place the next person the server hears of takes. */
  readonly nextPersonPlace: number;
  /** The place the next item the server hears of takes. */
  readonly nextItemPlace: number;
  readonly people: Readonly<Record<ParticipantId, PersonRow>>;
  readonly items: Readonly<Record<ItemId, ItemRow>>;
  /** Keyed by `claimKey`. */
  readonly claims: Readonly<Record<string, Latest<boolean>>>;
  readonly currency: Latest<CurrencyCode>;
  readonly exchange: Latest<Exchange | null>;
};

const BEFORE_ANY: Stamp = { tick: 0, phone: '' };

/** A room no phone has changed, whose receipt is in `currency`. */
export function emptyRoom(currency: CurrencyCode): Room {
  return {
    applied: [],
    tick: 0,
    nextPersonPlace: 0,
    nextItemPlace: 0,
    people: {},
    items: {},
    claims: {},
    currency: { value: currency, at: BEFORE_ANY },
    exchange: { value: null, at: BEFORE_ANY },
  };
}

/** Whether `a` was made after `b`. */
export function isLater(a: Stamp, b: Stamp): boolean {
  return a.tick !== b.tick ? a.tick > b.tick : a.phone > b.phone;
}

/** The stamp `phone`'s next change takes, after the room it reads, whose highest tick is `tick`. */
export function nextStamp(tick: number, phone: string): Stamp {
  return { tick: tick + 1, phone };
}

function claimKey(item: ItemId, person: ParticipantId): string {
  return `${item}::${person}`;
}

function latest<T>(now: Latest<T>, value: T, at: Stamp): Latest<T> {
  return isLater(at, now.at) ? { value, at } : now;
}

function withoutClaims(claims: Room['claims'], gone: (key: string) => boolean): Room['claims'] {
  return Object.fromEntries(Object.entries(claims).filter(([key]) => !gone(key)));
}

/** A change of one kind, with its id and stamp. */
type ChangeOf<K extends RoomChangeKind['kind']> = Extract<RoomChange, { readonly kind: K }>;

function join(room: Room, change: ChangeOf<'join'>): Room {
  if (room.people[change.person] !== undefined) return room;
  return {
    ...room,
    nextPersonPlace: room.nextPersonPlace + 1,
    people: {
      ...room.people,
      [change.person]: {
        id: change.person,
        place: room.nextPersonPlace,
        name: { value: change.name, at: change.at },
        removed: false,
      },
    },
  };
}

function rename(room: Room, change: ChangeOf<'rename'>): Room {
  const person = room.people[change.person];
  if (person === undefined) return room;
  return {
    ...room,
    people: {
      ...room.people,
      [change.person]: { ...person, name: latest(person.name, change.name, change.at) },
    },
  };
}

function remove(room: Room, change: ChangeOf<'remove'>): Room {
  const person = room.people[change.person];
  if (person === undefined) return room;
  return {
    ...room,
    people: { ...room.people, [change.person]: { ...person, removed: true } },
    claims: withoutClaims(room.claims, (key) => key.endsWith(`::${change.person}`)),
  };
}

function addItem(room: Room, change: ChangeOf<'addItem'>): Room {
  if (room.items[change.item] !== undefined) return room;
  return {
    ...room,
    nextItemPlace: room.nextItemPlace + 1,
    items: {
      ...room.items,
      [change.item]: {
        id: change.item,
        place: room.nextItemPlace,
        name: change.name,
        deleted: false,
      },
    },
  };
}

function deleteItem(room: Room, change: ChangeOf<'deleteItem'>): Room {
  const item = room.items[change.item];
  if (item === undefined) return room;
  return {
    ...room,
    items: { ...room.items, [change.item]: { ...item, deleted: true } },
    claims: withoutClaims(room.claims, (key) => key.startsWith(`${change.item}::`)),
  };
}

/** Whether `room` lists the person and the item a claim is about. */
function canClaim(room: Room, change: ChangeOf<'claim'>): boolean {
  const person = room.people[change.person];
  const item = room.items[change.item];
  return person !== undefined && !person.removed && item !== undefined && !item.deleted;
}

function claim(room: Room, change: ChangeOf<'claim'>): Room {
  if (!canClaim(room, change)) return room;
  const key = claimKey(change.item, change.person);
  const now = room.claims[key] ?? { value: false, at: BEFORE_ANY };
  return { ...room, claims: { ...room.claims, [key]: latest(now, change.claimed, change.at) } };
}

function applyKind(room: Room, change: RoomChange): Room {
  switch (change.kind) {
    case 'join':
      return join(room, change);
    case 'rename':
      return rename(room, change);
    case 'remove':
      return remove(room, change);
    case 'addItem':
      return addItem(room, change);
    case 'deleteItem':
      return deleteItem(room, change);
    case 'claim':
      return claim(room, change);
    case 'currency':
      return { ...room, currency: latest(room.currency, change.currency, change.at) };
    case 'exchange':
      return { ...room, exchange: latest(room.exchange, change.exchange, change.at) };
  }
}

/**
 * The room once `change` is applied. The server runs it on each change it receives, and a phone on
 * each it hasn't heard back yet. A change already applied returns the room unchanged.
 */
export function applyChange(room: Room, change: RoomChange): Room {
  if (room.applied.includes(change.id)) return room;
  const changed = applyKind(room, change);
  return {
    ...changed,
    applied: [...room.applied, change.id],
    tick: Math.max(room.tick, change.at.tick),
  };
}

/** The room once each of `changes` is applied, in turn. */
export function applyChanges(room: Room, changes: readonly RoomChange[]): Room {
  return changes.reduce(applyChange, room);
}

/** A person as a phone shows them: their colour comes from their place, wrapped after 7. */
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
  readonly currency: CurrencyCode;
  /** The exchange, only while it's from the receipt's currency. */
  readonly exchange: Exchange | null;
};

const COLOURS = 7;

/** What a phone shows of `room`: people and items in the order the server placed them. */
export function readRoom(room: Room): ShownRoom {
  const people = Object.values(room.people)
    .filter((person) => !person.removed)
    .toSorted((a, b) => a.place - b.place);
  const items = Object.values(room.items)
    .filter((item) => !item.deleted)
    .toSorted((a, b) => a.place - b.place);
  const exchange = room.exchange.value;
  return {
    people: people.map((person) => ({
      id: person.id,
      name: person.name.value,
      colourIdx: person.place % COLOURS,
    })),
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      claimedBy: people
        .map((person) => person.id)
        .filter((person) => room.claims[claimKey(item.id, person)]?.value === true),
    })),
    currency: room.currency.value,
    exchange: exchange !== null && exchange.base === room.currency.value ? exchange : null,
  };
}
