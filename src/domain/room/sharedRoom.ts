import { z } from 'zod';

import { type Amount, type Rate, encodeAmount } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';
import type { ReceiptSeed } from '@/domain/receipt/receiptSeed';
import {
  type ChangeableAmount,
  type ItemId,
  type Participant,
  type ParticipantId,
  type ReceiptItem,
  type RoomMeta,
  type RoomMetaFields,
  type RoomSnapshot,
  PARTICIPANT_COLOURS,
  itemIdSchema,
  nameKey,
  participantIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
  tipsRecordedSchema,
} from '@/domain/receipt/roomSnapshot';
import { storedTextSchema } from '@/utils/schemas/storedText';
import {
  type DocumentHandle,
  document,
  either,
  keeper,
  link,
  listKeeper,
  row,
  value,
} from '@/utils/sharedDefinition';
import type { SharedCopy, Write } from '@/utils/sharedDocument';

import { shownNumbers } from './shownNames';
import { storedExchange, storedSeed } from './storedRoom';

// A receipt many phones split at once, as a shared document. The receipt itself stays as the room
// was made with it: only its people, their claims, its exchange, its bank charge and a tip it
// didn't record change (#499). As a shared document, its details are the document's
// values, its people and items are tables, and each claim links an item to a person. How two phones'
// edits merge is the document's. This module describes the room: what it holds, the actions that
// change it, and what a copy shows. sharedRoom.readme.md says how to add a detail, a field or an
// edit.

/** The currency to show amounts in, with its rate from the receipt's, or null for none. */
type Exchange = {
  readonly currency: CurrencyCode;
  readonly rate: Rate | null;
  readonly date: RateDate | null;
} | null;

/** What a person does to the room. */
export type RoomEdit =
  | { readonly kind: 'addPerson'; readonly person: ParticipantId; readonly name: string }
  | { readonly kind: 'renamePerson'; readonly person: ParticipantId; readonly name: string }
  /** Removes the person for good, with their claims. */
  | { readonly kind: 'removePerson'; readonly person: ParticipantId }
  /** Claims the item for each of the people, or takes each one's claim back. */
  | {
      readonly kind: 'claim';
      readonly item: ItemId;
      readonly people: readonly ParticipantId[];
      readonly claimed: boolean;
    }
  /** Sets the bank charge, or a tip the receipt didn't record. One it recorded stays as it is. */
  | { readonly kind: 'setAmount'; readonly key: ChangeableAmount; readonly amount: Amount }
  /** Sets the currency to show amounts in, or none. `base` is the receipt's, which a rate is from. */
  | { readonly kind: 'setExchange'; readonly base: CurrencyCode; readonly to: Exchange }
  /** Fills a new room from a receipt. `people` has an id for each name on its roster. */
  | {
      readonly kind: 'seed';
      readonly seed: ReceiptSeed;
      readonly people: readonly ParticipantId[];
    };

// What the room holds

/**
 * A value this module reads as a whole room does: the schemas that check a detail or a price need
 * the room's currency, so `seen` checks them, once the currency is known.
 */
const stored = value(z.unknown(), { resolve: either, fallback: undefined });

/** A description of each of `Fields`, so a field written and never described can't compile. */
type Described<Fields> = Readonly<Record<keyof Fields, unknown>> &
  Readonly<Record<string, unknown>>;

const colourSchema = z
  .int()
  .min(0)
  .max(PARTICIPANT_COLOURS - 1)
  .catch(0);

const person = row({
  id: participantIdSchema,
  given: { colour: value(colourSchema, { resolve: either, fallback: 0 }) },
  values: { name: value(storedTextSchema('Friend'), { resolve: either, fallback: 'Friend' }) },
  actions: (one) => ({
    /** Refuses a name with no letter or digit, which names nobody. */
    rename: (name: string) => (nameKey(name) === null ? null : one.set({ name: name.trim() })),
    /** Removes the person for good, with their claims. */
    remove: () => one.remove(),
  }),
});

const item = row({
  id: itemIdSchema,
  given: {},
  // `satisfies`, so an item's field that isn't described here fails the type check.
  values: { name: stored, en: stored, eur: stored } satisfies Described<ItemFields>,
  actions: (one) => ({
    change: (fields: Partial<ItemFields>) =>
      one.set(storedFields<ItemFields>(fields, storedItemField)),
    /** Deletes the item for good, with its claims. */
    remove: () => one.remove(),
  }),
});

const details = {
  title: stored,
  address: stored,
  phone: stored,
  website: stored,
  purchasedAt: stored,
  mealType: stored,
  total: stored,
  tax: stored,
  serviceCharge: stored,
  cardTipEur: stored,
  cashTipEur: stored,
  bankUsd: stored,
  currency: stored,
  exchange: stored,
} satisfies Described<RoomMetaFields>;
const tables = { people: person, items: item };
const links = {
  // Whether a person claims an item. Anything but `true` is no claim.
  claims: link('items', 'people', z.boolean().catch(false), { resolve: either, fallback: false }),
};

/** The room as an action finds it. */
type Room = DocumentHandle<typeof details, typeof tables, typeof links>;

/** A whole number from `text`, the same on every copy: its 32-bit FNV-1a hash. */
function hashOf(text: string): number {
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01_00_01_93) >>> 0;
  }
  return hash;
}

/**
 * The colour used least among `colours`. A tie goes by `id`, so two people who join at once on
 * phones that list the same people usually get different colours.
 */
function freshColour(colours: readonly number[], id: ParticipantId): number {
  const counts = Array.from(
    { length: PARTICIPANT_COLOURS },
    (_, colour) => colours.filter((each) => each === colour).length,
  );
  const fewest = Math.min(...counts);
  const unused = counts.flatMap((count, colour) => (count === fewest ? [colour] : []));
  return unused[hashOf(id) % unused.length] ?? 0;
}

/** The writes that add people by name, each in a fresh colour, or null when a name names nobody. */
function addPeople(
  room: Room,
  people: readonly { readonly id: ParticipantId; readonly name: string }[],
): readonly Write[] | null {
  if (people.some(({ name }) => nameKey(name) === null)) return null;
  const colours = room.shown.tables.people.map(({ given }) => given.colour);
  const writes: Write[] = [];
  for (const { id, name } of people) {
    const colour = freshColour(colours, id);
    colours.push(colour);
    writes.push(room.tables.people.add(id, { colour }, { name: name.trim() }));
  }
  return writes;
}

/** Each of `fields` that's set, as `store` stores it. */
function storedFields<T extends object>(
  fields: Readonly<Partial<T>>,
  store: <K extends keyof T>(key: K, value: T[K]) => unknown,
): { readonly [K in keyof T]?: unknown } {
  const kept: { [K in keyof T]?: unknown } = {};
  for (const key in fields) {
    const each = fields[key];
    if (each !== undefined) kept[key] = store(key, each);
  }
  return kept;
}

/** The writes that fill a new room from a receipt, or null when it lacks an id for a name. */
function seedWrites(
  room: Room,
  seed: ReceiptSeed,
  people: readonly ParticipantId[],
): readonly Write[] | null {
  const filled = storedSeed(seed);
  const named = filled.people.flatMap((name, index) => {
    const id = people[index];
    return id === undefined ? [] : [{ id, name }];
  });
  const added = addPeople(room, named);
  if (added === null || named.length < filled.people.length) return null;
  return [
    room.set(filled.details),
    ...filled.items.map(({ id, values }) => room.tables.items.add(id, {}, values)),
    ...added,
  ];
}

const described = document({
  values: details,
  tables,
  links,
  actions: (room) => ({
    addPerson: (id: ParticipantId, name: string) => addPeople(room, [{ id, name }]),
    addItem: (id: ItemId, fields: ItemFields) => [
      room.tables.items.add(id, {}, storedFields<ItemFields>(fields, storedItemField)),
    ],
    /** Claims the item for each of the people, or takes each one's claim back. */
    claim: (id: ItemId, people: readonly ParticipantId[], claimed: boolean) =>
      people.map((each) => room.links.claims(id, each, claimed)),
    setDetails: (fields: Partial<RoomMetaFields>) => [
      room.set(storedFields<RoomMetaFields>(fields, storedDetail)),
    ],
    /** Sets the currency to show amounts in, or none. `base` is the receipt's. */
    setExchange: (base: CurrencyCode, to: Exchange) => {
      const { currency, rate, date } = to ?? { currency: null, rate: null, date: null };
      return [room.set({ exchange: storedExchange(base, currency, rate, date) })];
    },
    /** Fills a new room from a receipt. `people` has an id for each name on its roster. */
    seed: (seed: ReceiptSeed, people: readonly ParticipantId[]) => seedWrites(room, seed, people),
  }),
});

// Showing

/** What a room shows of the receipt, as the app's screens read it. */
export type ShownRoom = Omit<RoomSnapshot, 'copy' | 'whoIsHere'>;

/** What reads an item's fields in a room of one currency. It's made anew only when that changes. */
function itemFieldsReader() {
  let last: ReturnType<typeof fieldsIn> | undefined;
  function fieldsIn(currency: CurrencyCode) {
    return { currency, schema: receiptItemFieldsSchema(currency) };
  }
  return (currency: CurrencyCode) => {
    if (last?.currency !== currency) last = fieldsIn(currency);
    return last.schema;
  };
}

/** Whether each of `people` claims an item, from `claimed`, which is in their order. */
function claimsOf(
  people: readonly ParticipantId[],
  claimed: readonly boolean[],
): Readonly<Record<ParticipantId, boolean>> {
  const claims: Record<ParticipantId, boolean> = {};
  people.forEach((id, index) => {
    claims[id] = claimed[index] === true;
  });
  return claims;
}

/**
 * The room as screens see it. A value worked out from more than one stored value is worked out
 * here: a detail or a price read in the room's currency, the number after a shared name, and each
 * item's claims. A person or an item that shows the same is the same object as before.
 */
const room = described.show(() => {
  const keepDetails = keeper<RoomMeta>();
  const keepPerson = keeper<Participant>();
  const keepPeople = listKeeper<Participant>();
  const keepItem = keeper<ReceiptItem>();
  const keepItems = listKeeper<ReceiptItem>();
  const fieldsIn = itemFieldsReader();

  return (held): ShownRoom => {
    const meta = keepDetails(held.values, [], () => roomMetaSchema.parse(held.values));
    const numbers = shownNumbers(held.tables.people.map(({ values }) => values.name));
    const participants = keepPeople(
      held.tables.people.map((each, index) => {
        const number = numbers[index] ?? null;
        return keepPerson(each, [number], () => {
          return { id: each.id, name: each.values.name, colorIdx: each.given.colour, number };
        });
      }),
    );
    const ids = participants.map(({ id }) => id);
    const items = keepItems(
      held.tables.items.map((each) => {
        const claimed = ids.map((id) => held.links.claims(each.id, id));
        return keepItem(each, [meta.currency, ...ids, ...claimed], () => {
          const read = fieldsIn(meta.currency).parse(each.values);
          return { id: each.id, ...read, claims: claimsOf(ids, claimed) };
        });
      }),
    );
    return { ...meta, participants, items };
  };
});

/**
 * What reads one room's copies as they change. After an edit, or a change from another phone, a
 * person, an item, or either list that shows the same is the same object as before. After a merge
 * of whole copies, as `roomCopyStore` makes on each save, they're new and equal. Make one for
 * each open room.
 */
export function roomReader(): (copy: SharedCopy) => ShownRoom {
  return room.reader();
}

/** What `copy` shows. Any phone may have written any of it, so every value has a fallback. */
export function showRoom(copy: SharedCopy): ShownRoom {
  return room.reader()(copy);
}

// Editing

/**
 * `copy` once `phone` has made `edit`. Null, and nothing changed, when the edit isn't allowed, such
 * as a name with no letter or digit, or is about a person or item the room no longer shows.
 */
// @crap-allow CRAP 11, complexity 11. A flat switch with one line for each kind of edit, which names the action that makes it. Each action is beside the part it changes.
export function editRoom(copy: SharedCopy, phone: string, edit: RoomEdit): SharedCopy | null {
  switch (edit.kind) {
    case 'addPerson':
      return room.act(copy, phone).addPerson(edit.person, edit.name);
    case 'renamePerson':
      return room.rows.people(copy, phone, edit.person).rename(edit.name);
    case 'removePerson':
      return room.rows.people(copy, phone, edit.person).remove();
    case 'addItem':
      return room.act(copy, phone).addItem(edit.item, edit.fields);
    case 'changeItem':
      return room.rows.items(copy, phone, edit.item).change(edit.fields);
    case 'deleteItem':
      return room.rows.items(copy, phone, edit.item).remove();
    case 'claim':
      return room.act(copy, phone).claim(edit.item, edit.people, edit.claimed);
    case 'setDetails':
      return room.act(copy, phone).setDetails(edit.details);
    case 'setExchange':
      return room.act(copy, phone).setExchange(edit.base, edit.to);
    case 'seed':
      return room.act(copy, phone).seed(edit.seed, edit.people);
  }
}
