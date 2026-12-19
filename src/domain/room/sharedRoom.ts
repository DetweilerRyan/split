import { z } from 'zod';

import { type Amount, type Rate, encodeAmount } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';
import type { ReceiptSeed } from '@/domain/receipt/receiptSeed';
import {
  type ChangeableAmount,
  type ItemId,
  type ParticipantId,
  type RoomSnapshot,
  PARTICIPANT_COLOURS,
  itemIdSchema,
  nameKey,
  participantIdSchema,
  receiptItemFieldsSchema,
  heldRoomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import { storedTextSchema } from '@/utils/schemas/storedText';
import { type DocumentHandle, document, either, link, row, value } from '@/utils/sharedDefinition';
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

/** A description of each of `Names`, so one that's written and never described can't compile. */
type Described<Names extends string> = Readonly<Record<Names, unknown>> &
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

// Nobody changes an item once its room is made, so it has no action: a seed adds it.
const item = row({
  id: itemIdSchema,
  given: {},
  values: { name: stored, en: stored, eur: stored },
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
  // Which tips the receipt recorded, which nobody changes.
  tipsRecorded: stored,
  // `satisfies`, so an amount that can be set and isn't described here fails the type check.
} satisfies Described<ChangeableAmount>;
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

/**
 * The seed's website, time of purchase and rate's date, each as the value it is, to go with
 * `details`, which was made without them: the room holds a date or a URL as what it is.
 */
function heldDetails(
  seed: ReceiptSeed,
  details: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { exchange } = details;
  const held = { website: seed.website, purchasedAt: seed.purchasedAt };
  return {
    // One the receipt doesn't print is left out, or blank.
    ...Object.fromEntries(Object.entries(held).filter(([, each]) => typeof each === 'object')),
    ...(typeof exchange === 'object' && exchange !== null
      ? { exchange: { ...exchange, date: seed.rateDate ?? '' } }
      : {}),
  };
}

/** The writes that fill a new room from a receipt, or null when it lacks an id for a name. */
function seedWrites(
  room: Room,
  seed: ReceiptSeed,
  people: readonly ParticipantId[],
): readonly Write[] | null {
  // Without the three details held as what they are, so none is turned to text on the way.
  const filled = storedSeed({
    ...seed,
    website: undefined,
    purchasedAt: undefined,
    rateDate: undefined,
  });
  const named = filled.people.flatMap((name, index) => {
    const id = people[index];
    return id === undefined ? [] : [{ id, name }];
  });
  const added = addPeople(room, named);
  if (added === null || named.length < filled.people.length) return null;
  return [
    room.set({ ...filled.details, ...heldDetails(seed, filled.details) }),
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
    /** Claims the item for each of the people, or takes each one's claim back. */
    claim: (id: ItemId, people: readonly ParticipantId[], claimed: boolean) =>
      people.map((each) => room.links.claims(id, each, claimed)),
    /**
     * Sets the bank charge, or a tip the receipt didn't record. Refuses a tip it did record, which
     * nobody changes once the room is made. The check is this phone's: a phone that hasn't heard
     * the room was made could still write one, which every copy then shows.
     */
    setAmount: (key: ChangeableAmount, amount: Amount) => {
      const recorded = tipsRecordedSchema.parse(room.shown.values.tipsRecorded);
      if (key !== 'bankUsd' && recorded[key]) return null;
      return [room.set({ [key]: encodeAmount(amount) })];
    },
    /** Sets the currency to show amounts in, or none. `base` is the receipt's. */
    setExchange: (base: CurrencyCode, to: Exchange) => {
      const { currency, rate, date } = to ?? { currency: null, rate: null, date: null };
      // The rate's date is held as the date it is, and none as `''`.
      const exchange = { ...storedExchange(base, currency, rate, null), date: date ?? '' };
      return [room.set({ exchange })];
    },
    /** Fills a new room from a receipt. `people` has an id for each name on its roster. */
    seed: (seed: ReceiptSeed, people: readonly ParticipantId[]) => seedWrites(room, seed, people),
  }),
});

// Showing

/** What a room shows of the receipt, as the app's screens read it. */
export type ShownRoom = Omit<RoomSnapshot, 'copy' | 'whoIsHere'>;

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
 * item's claims.
 */
const room = described.show((held): ShownRoom => {
  const meta = heldRoomMetaSchema.parse(held.values);
  const numbers = shownNumbers(held.tables.people.map(({ values }) => values.name));
  const participants = held.tables.people.map((each, index) => {
    const number = numbers[index] ?? null;
    return { id: each.id, name: each.values.name, colorIdx: each.given.colour, number };
  });
  const ids = participants.map(({ id }) => id);
  // One schema reads every item, so a room's 200 items don't each build their own.
  const fields = receiptItemFieldsSchema(meta.currency);
  const items = held.tables.items.map((each) => {
    const claimed = ids.map((id) => held.links.claims(each.id, id));
    return { id: each.id, ...fields.parse(each.values), claims: claimsOf(ids, claimed) };
  });
  return { ...meta, participants, items };
});

/**
 * What reads one room's copies as they change. A person or an item that shows the same after a
 * change is the same object as before, so a screen can tell what changed by identity. Make one
 * for each open room.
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
export function editRoom(copy: SharedCopy, phone: string, edit: RoomEdit): SharedCopy | null {
  switch (edit.kind) {
    case 'addPerson':
      return room.act(copy, phone).addPerson(edit.person, edit.name);
    case 'renamePerson':
      return room.rows.people(copy, phone, edit.person).rename(edit.name);
    case 'removePerson':
      return room.rows.people(copy, phone, edit.person).remove();
    case 'claim':
      return room.act(copy, phone).claim(edit.item, edit.people, edit.claimed);
    case 'setAmount':
      return room.act(copy, phone).setAmount(edit.key, edit.amount);
    case 'setExchange':
      return room.act(copy, phone).setExchange(edit.base, edit.to);
    case 'seed':
      return room.act(copy, phone).seed(edit.seed, edit.people);
  }
}
