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
  tipsRecordedSchema,
} from '@/domain/receipt/roomSnapshot';
import { type SharedCopy, type Writes, shared } from '@/utils/shared-document/sharedDocument';

import { shownNumbers } from './shownNames';
import { storedExchange, storedSeed } from './storedRoom';

// A receipt many phones split at once, as a shared document. The receipt itself stays as the room
// was made with it: only its people, their claims, its exchange, its bank charge and a tip it
// didn't record change (#499). As a shared document, it's a record of its details, a list of its
// people and a list of its items, each of which holds the set of people who claim it. How two
// phones' edits merge is the document's. This module describes the room: what it holds, the
// actions that change it, and what a copy shows. sharedRoom.readme.md says how to add a detail, a field or an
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
 * the room's currency, so the room's `select` checks them, once the currency is known.
 */
const stored = shared.unknown();

const participantId = shared.string().brand((id) => participantIdSchema.safeParse(id).data ?? null);
const itemId = shared.string().brand((id) => itemIdSchema.safeParse(id).data ?? null);

const person = shared
  .record({
    // Anything but text with something in it shows as "Friend".
    name: shared.string().min(1).fallback('Friend'),
    // Set when the person is added, and by nothing after.
    colour: shared
      .number()
      .int()
      .min(0)
      .max(PARTICIPANT_COLOURS - 1)
      .fallback(0),
  })
  .actions((one) => ({
    /** Refuses a name with no letter or digit, which names nobody. */
    rename: (name: string) => (nameKey(name) === null ? null : one.name.set(name.trim())),
  }));

// Nobody changes an item once its room is made, but for who claims it: a seed adds it.
const item = shared.record({
  name: stored,
  en: stored,
  eur: stored,
  /** The people who claim it. One who's left the room may still be here: the room leaves them out. */
  claimedBy: shared.set(participantId),
});

/** A description of each of `Names`, so one that's written and never described can't compile. */
type Described<Names extends string> = Readonly<Record<Names, unknown>> &
  Readonly<Record<string, unknown>>;

const details = shared.record({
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
} satisfies Described<ChangeableAmount>);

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

/**
 * The seed's time of purchase and rate's date, each as the value it is, to go with `details`,
 * which was made without them: the room holds a date as what it is. Its website is text, as the
 * receipt wrote it, since nothing can freeze a `URL`.
 */
function heldDetails(
  seed: ReceiptSeed,
  filled: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { exchange } = filled;
  return {
    // One the receipt doesn't print is left out.
    ...(seed.purchasedAt === undefined ? {} : { purchasedAt: seed.purchasedAt }),
    ...(typeof exchange === 'object' && exchange !== null
      ? { exchange: { ...exchange, date: seed.rateDate ?? '' } }
      : {}),
  };
}

const described = shared
  .record({
    details,
    people: shared.list(person, participantId),
    items: shared.list(item, itemId),
  })
  // People
  .actions((room, read) => ({
    /** Adds people by name, each in a fresh colour. Refuses a name that names nobody. */
    addPeople: (people: readonly { readonly id: ParticipantId; readonly name: string }[]) => {
      if (people.some(({ name }) => nameKey(name) === null)) return null;
      // Each action reads the room as it was before these writes, so two of one id would both go in.
      if (new Set(people.map(({ id }) => id)).size < people.length) return null;
      const colours = read().people.map(({ value }) => value.colour);
      const writes: (Writes | null)[] = [];
      for (const { id, name } of people) {
        const colour = freshColour(colours, id);
        colours.push(colour);
        writes.push(room.people.insert(id, { name: name.trim(), colour }));
      }
      return shared.together(...writes);
    },
    renamePerson: (id: ParticipantId, name: string) => room.people.at(id).rename(name),
    /** Removes the person, and takes back each of their claims, so none is left stored. */
    removePerson: (id: ParticipantId) =>
      shared.together(
        room.people.remove(id),
        ...read().items.flatMap((each) =>
          each.value.claimedBy.includes(id) ? [room.items.at(each.id).claimedBy.remove(id)] : [],
        ),
      ),
  }))
  // Claims
  .actions((room, read) => ({
    /**
     * Claims the item for each of the people, or takes each one's claim back. Refuses when the
     * item or one of the people isn't in the room.
     */
    claim: (id: ItemId, people: readonly ParticipantId[], claimed: boolean) => {
      const here = new Set(read().people.map((each) => each.id));
      const { claimedBy } = room.items.at(id);
      return shared.together(
        ...people.map((each) => {
          if (!here.has(each)) return null;
          return claimed ? claimedBy.add(each) : claimedBy.remove(each);
        }),
      );
    },
  }))
  // The amounts anyone can set
  .actions((room, read) => ({
    /**
     * Sets the bank charge, or a tip the receipt didn't record. Refuses a tip it did record, which
     * nobody changes once the room is made. The check is this phone's: a phone that hasn't heard
     * the room was made could still write one, which every copy then shows.
     */
    setAmount: (key: ChangeableAmount, amount: Amount) => {
      const recorded = tipsRecordedSchema.parse(read().details.tipsRecorded);
      if (key !== 'bankUsd' && recorded[key]) return null;
      return room.details[key].set(encodeAmount(amount));
    },
    /** Sets the currency to show amounts in, or none. `base` is the receipt's. */
    setExchange: (base: CurrencyCode, to: Exchange) => {
      const { currency, rate, date } = to ?? { currency: null, rate: null, date: null };
      // The rate's date is held as the date it is, and none as `''`.
      return room.details.exchange.set({
        ...storedExchange(base, currency, rate, null),
        date: date ?? '',
      });
    },
  }))
  // A new room
  .actions((room) => ({
    addPerson: (id: ParticipantId, name: string) => room.addPeople([{ id, name }]),
    /** Fills a new room from a receipt. `people` has an id for each name on its roster. */
    seed: (seed: ReceiptSeed, people: readonly ParticipantId[]) => {
      // Without the two details held as what they are, so neither is turned to text on the way.
      const filled = storedSeed({ ...seed, purchasedAt: undefined, rateDate: undefined });
      const named = filled.people.flatMap((name, index) => {
        const id = people[index];
        return id === undefined ? [] : [{ id, name }];
      });
      if (named.length < filled.people.length) return null;
      if (new Set(filled.items.map(({ id }) => id)).size < filled.items.length) return null;
      const values: Readonly<Record<string, unknown>> = {
        ...filled.details,
        ...heldDetails(seed, filled.details),
      };
      return shared.together(
        // Each detail the receipt has.
        ...Object.entries(room.details).flatMap(([name, detail]) =>
          values[name] === undefined ? [] : [detail.set(values[name])],
        ),
        ...filled.items.map(({ id, values: fields }) => room.items.insert(id, fields)),
        room.addPeople(named),
      );
    },
  }));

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
const room = described.select((held): ShownRoom => {
  const meta = heldRoomMetaSchema.parse(held.details);
  const numbers = shownNumbers(held.people.map(({ value }) => value.name));
  const participants = held.people.map(({ id, value }, index) => {
    const number = numbers[index] ?? null;
    return { id, name: value.name, colorIdx: value.colour, number };
  });
  const ids = participants.map(({ id }) => id);
  // One schema reads every item, so a room's 200 items don't each build their own.
  const fields = receiptItemFieldsSchema(meta.currency);
  const items = held.items.map(({ id, value: { claimedBy, ...values } }) => {
    // Only people in the room: a claim by one who's left is left out.
    const claimed = ids.map((each) => claimedBy.includes(each));
    return { id, ...fields.parse(values), claims: claimsOf(ids, claimed) };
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
  return room.read(copy);
}

// Editing

/**
 * `copy` once `phone` has made `edit`. Null, and nothing changed, when the edit isn't allowed, such
 * as a name with no letter or digit, or is about a person or item the room no longer shows.
 */
export function editRoom(copy: SharedCopy, phone: string, edit: RoomEdit): SharedCopy | null {
  const act = room.on(copy, phone);
  switch (edit.kind) {
    case 'addPerson':
      return act.addPerson(edit.person, edit.name);
    case 'renamePerson':
      return act.renamePerson(edit.person, edit.name);
    case 'removePerson':
      return act.removePerson(edit.person);
    case 'claim':
      return act.claim(edit.item, edit.people, edit.claimed);
    case 'setAmount':
      return act.setAmount(edit.key, edit.amount);
    case 'setExchange':
      return act.setExchange(edit.base, edit.to);
    case 'seed':
      return act.seed(edit.seed, edit.people);
  }
}
