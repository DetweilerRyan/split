import { z } from 'zod';

import type { Rate } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';
import type { ReceiptSeed } from '@/domain/receipt/receiptSeed';
import {
  type ItemFields,
  type ItemId,
  type Participant,
  type ParticipantId,
  type ReceiptItem,
  type RoomMetaFields,
  type RoomSnapshot,
  PARTICIPANT_COLOURS,
  nameKey,
  parseItemId,
  parseParticipantId,
  participantFieldsSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import {
  type RowRef,
  type SharedCopy,
  type SharedView,
  type Write,
  readCopy,
  record,
} from '@/utils/sharedDocument';

import { shownNumbers } from './shownNames';
import { storedDetail, storedExchange, storedItemField, storedSeed } from './storedRoom';

// A receipt many phones split at once, as a shared document: its details are the document's
// values, its people and items are tables, and each claim links an item to a person. How two phones'
// edits merge is the document's. This module says what an edit writes, and what a copy shows.
// sharedRoom.readme.md says how to add a detail, a field or an edit.

/** What a person does to the room. */
export type RoomEdit =
  | { readonly kind: 'addPerson'; readonly person: ParticipantId; readonly name: string }
  | { readonly kind: 'renamePerson'; readonly person: ParticipantId; readonly name: string }
  /** Removes the person for good, with their claims. */
  | { readonly kind: 'removePerson'; readonly person: ParticipantId }
  | { readonly kind: 'addItem'; readonly item: ItemId; readonly fields: ItemFields }
  | { readonly kind: 'changeItem'; readonly item: ItemId; readonly fields: Partial<ItemFields> }
  /** Deletes the item for good, with its claims. */
  | { readonly kind: 'deleteItem'; readonly item: ItemId }
  /** Claims the item for each of the people, or takes each one's claim back. */
  | {
      readonly kind: 'claim';
      readonly item: ItemId;
      readonly people: readonly ParticipantId[];
      readonly claimed: boolean;
    }
  | { readonly kind: 'setDetails'; readonly details: Partial<RoomMetaFields> }
  /** Sets the currency to show amounts in, or none. `base` is the receipt's, which a rate is from. */
  | {
      readonly kind: 'setExchange';
      readonly base: CurrencyCode;
      readonly to: {
        readonly currency: CurrencyCode;
        readonly rate: Rate | null;
        readonly date: RateDate | null;
      } | null;
    }
  /** Fills a new room from a receipt. `people` has an id for each name on its roster. */
  | {
      readonly kind: 'seed';
      readonly seed: ReceiptSeed;
      readonly people: readonly ParticipantId[];
    };

function personRow(id: ParticipantId): RowRef {
  return { table: 'people', id };
}

function itemRow(id: ItemId): RowRef {
  return { table: 'items', id };
}

// Showing

/** What a room shows of the receipt, as the app's screens read it. */
export type ShownRoom = Omit<RoomSnapshot, 'copy' | 'whoIsHere'>;

const givenSchema = z.object({
  colour: z
    .int()
    .min(0)
    .max(PARTICIPANT_COLOURS - 1)
    .catch(0),
});

function shownPeople(view: SharedView): readonly Participant[] {
  const people = view.rows('people').flatMap(({ id: text, given, values }) => {
    const id = parseParticipantId(text);
    if (id === null) return [];
    const { name } = participantFieldsSchema.parse(values);
    return [{ id, name, colorIdx: givenSchema.parse(given).colour }];
  });
  const numbers = shownNumbers(people.map(({ name }) => name));
  return people.map((person, index) => ({ ...person, number: numbers[index] ?? null }));
}

function shownItems(
  view: SharedView,
  currency: CurrencyCode,
  people: readonly Participant[],
): readonly ReceiptItem[] {
  // One schema reads every item, so a room's 200 items don't each build their own.
  const fieldsSchema = receiptItemFieldsSchema(currency);
  return view.rows('items').flatMap(({ id: text, values }) => {
    const id = parseItemId(text);
    if (id === null) return [];
    const claims: Record<ParticipantId, boolean> = {};
    people.forEach((person) => {
      claims[person.id] = view.link('claims', itemRow(id), personRow(person.id)) === true;
    });
    return [{ id, ...fieldsSchema.parse(values), claims }];
  });
}

/** What `copy` shows. Any phone may have written any of it, so every value has a fallback. */
export function showRoom(copy: SharedCopy): ShownRoom {
  const view = readCopy(copy);
  const details = roomMetaSchema.parse(view.values);
  const participants = shownPeople(view);
  return { ...details, participants, items: shownItems(view, details.currency, participants) };
}

// Editing

/** A whole number from `text`, the same on every copy: its 32-bit FNV-1a hash. */
function hashOf(text: string): number {
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01_00_01_93) >>> 0;
  }
  return hash;
}

/**
 * The colour used least among `colours`. A tie goes by `person`'s id, so two people who join at once
 * on phones that list the same people usually get different colours.
 */
function freshColour(colours: readonly number[], person: ParticipantId): number {
  const counts = Array.from(
    { length: PARTICIPANT_COLOURS },
    (_, colour) => colours.filter((each) => each === colour).length,
  );
  const fewest = Math.min(...counts);
  const unused = counts.flatMap((count, colour) => (count === fewest ? [colour] : []));
  return unused[hashOf(person) % unused.length] ?? 0;
}

/** The writes that add people by name, each in a fresh colour, or null when a name names nobody. */
function addPeople(
  copy: SharedCopy,
  people: readonly { readonly id: ParticipantId; readonly name: string }[],
): readonly Write[] | null {
  if (people.some(({ name }) => nameKey(name) === null)) return null;
  const colours = shownPeople(readCopy(copy)).map(({ colorIdx }) => colorIdx);
  const writes: Write[] = [];
  for (const { id, name } of people) {
    const colour = freshColour(colours, id);
    colours.push(colour);
    writes.push({
      kind: 'addRow',
      ...personRow(id),
      given: { colour },
      values: { name: name.trim() },
    });
  }
  return writes;
}

/** Each of `fields` that's set, as `store` stores it. */
function storedFields<T extends object>(
  fields: Readonly<Partial<T>>,
  store: <K extends keyof T>(key: K, value: T[K]) => unknown,
): Readonly<Record<string, unknown>> {
  const stored: Record<string, unknown> = {};
  for (const key in fields) {
    const value = fields[key];
    if (value !== undefined) stored[key] = store(key, value);
  }
  return stored;
}

/** The writes that fill a new room from a receipt, or null when it lacks an id for a name. */
function seedWrites(
  copy: SharedCopy,
  { seed, people }: Extract<RoomEdit, { readonly kind: 'seed' }>,
): readonly Write[] | null {
  const stored = storedSeed(seed);
  const named = stored.people.flatMap((name, index) => {
    const id = people[index];
    return id === undefined ? [] : [{ id, name }];
  });
  const added = addPeople(copy, named);
  if (added === null || named.length < stored.people.length) return null;
  return [
    { kind: 'setValues', values: stored.details },
    ...stored.items.map(({ id, values }): Write => {
      return { kind: 'addRow', ...itemRow(id), given: {}, values };
    }),
    ...added,
  ];
}

/** What `edit` writes to the room `copy` shows, or null when it isn't allowed. */
// @crap-allow CRAP 13, complexity 13. A flat switch with one short case for each kind of edit, which reads best in one place. Split it if a case needs logic of its own.
function writesOf(copy: SharedCopy, edit: RoomEdit): readonly Write[] | null {
  switch (edit.kind) {
    case 'addPerson':
      return addPeople(copy, [{ id: edit.person, name: edit.name }]);
    case 'renamePerson':
      return nameKey(edit.name) === null
        ? null
        : [{ kind: 'setRow', ...personRow(edit.person), values: { name: edit.name.trim() } }];
    case 'removePerson':
      return [{ kind: 'removeRow', ...personRow(edit.person) }];
    case 'addItem': {
      const values = storedFields<ItemFields>(edit.fields, storedItemField);
      return [{ kind: 'addRow', ...itemRow(edit.item), given: {}, values }];
    }
    case 'changeItem': {
      const values = storedFields<ItemFields>(edit.fields, storedItemField);
      return [{ kind: 'setRow', ...itemRow(edit.item), values }];
    }
    case 'deleteItem':
      return [{ kind: 'removeRow', ...itemRow(edit.item) }];
    case 'claim':
      return edit.people.map((person) => ({
        kind: 'setLink',
        link: 'claims',
        from: itemRow(edit.item),
        to: personRow(person),
        value: edit.claimed,
      }));
    case 'setDetails':
      return [
        { kind: 'setValues', values: storedFields<RoomMetaFields>(edit.details, storedDetail) },
      ];
    case 'setExchange': {
      const { currency, rate, date } = edit.to ?? { currency: null, rate: null, date: null };
      const exchange = storedExchange(edit.base, currency, rate, date);
      return [{ kind: 'setValues', values: { exchange } }];
    }
    case 'seed':
      return seedWrites(copy, edit);
  }
}

/**
 * `copy` once `phone` has made `edit`. Null, and nothing changed, when the edit isn't allowed, such
 * as a name with no letter or digit, or is about a person or item the room no longer shows.
 */
export function editRoom(copy: SharedCopy, phone: string, edit: RoomEdit): SharedCopy | null {
  const writes = writesOf(copy, edit);
  return writes === null ? null : record(copy, phone, writes);
}
