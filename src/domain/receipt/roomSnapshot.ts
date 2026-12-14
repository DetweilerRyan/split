import { z } from 'zod';
import { type Amount, amountSchema, chargeSchema, rateSchema, tipSchema } from '../money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyCodeSchema,
  defaultCurrencyCode,
} from '../money/currency';
import { rateDateSchema } from '../money/rateDate';
import { purchasedAtSchema } from './purchasedAt';
import { phoneSchema, websiteSchema } from './restaurantLinks';
import { numberOrZeroSchema } from '@/utils/schemas/numberOrZero';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import { storedTextSchema } from '@/utils/schemas/storedText';

// A participant id in the form participantId mints, since #100: `p-` and one or more words of
// letters, combining marks and digits, in any script, joined by `-`. Ids stored under the older
// ASCII-only rule, such as `p-jos`, have the same form. `p-` on its own, which that rule gave a
// name with no ASCII letter or digit, doesn't, and nor does any other string. The owner chose
// "Only today's format" on #124.
const participantIdPattern = /^p-[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;

export const participantIdSchema = z
  .string()
  // No message of its own: the app reads only whether an id parses, never why it doesn't.
  .regex(participantIdPattern)
  .brand<'ParticipantId'>();

/** A participant id that has been checked. Only parsing, or `participantId`, produces one. */
export type ParticipantId = z.infer<typeof participantIdSchema>;

/** The participant id in `value`, or `null` when it isn't one. */
export function parseParticipantId(value: unknown): ParticipantId | null {
  const result = participantIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

export const MAX_ITEM_ID = 64;

// Item ids have never had a format: the app mints `item-<time>-<random>`, and a seed may give any
// text up to 64 characters, such as `item-0`. So any non-empty string up to that length is one, as
// the owner chose on #124.
export const itemIdSchema = z.string().min(1).max(MAX_ITEM_ID).brand<'ItemId'>();

/** An item id that has been checked. Only parsing produces one. */
export type ItemId = z.infer<typeof itemIdSchema>;

/** The item id in `value`, or `null` when it isn't one. */
export function parseItemId(value: unknown): ItemId | null {
  const result = itemIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

/**
 * A new item's id, `item-<now>-<suffix>`, from `now` in epoch milliseconds and a `random` number
 * from 0 up to 1, such as `Math.random()` in the shell. The suffix is up to five base-36 digits of
 * `random`, so two items added in the same millisecond almost never share an id.
 */
export function createItemId(now: number, random: number): ItemId {
  return itemIdSchema.parse(`item-${now}-${random.toString(36).slice(2, 7)}`);
}

/** Where an item with no stored order sorts: after the items the app has numbered. */
const UNORDERED = 999;

/**
 * An item's fields besides its id and claims, in a room whose currency is `code`, read from what a
 * device stored, each with its fallback, so reading never fails. Its price reads as `invalid` when it's
 * past `code`'s limit, as when the room's currency changes to one with more decimals. Its `order`
 * reads through `numberOrZeroSchema`, so numeric text reads as its number, and anything else as 0. A
 * missing or null one reads as 999, which sorts it last. Each call builds the schema afresh, so
 * reading a room's items builds it once and reuses it.
 */
export function receiptItemFieldsSchema(code: CurrencyCode) {
  return z
    .object({
      name: storedTextSchema('Item'),
      en: storedTextSchema(''),
      eur: storedAmountSchema(code),
      order: numberOrZeroSchema.nullish().transform((order) => order ?? UNORDERED),
    })
    .readonly();
}

/** An item on the receipt, with each participant's claim on it. */
export type ReceiptItem = z.output<ReturnType<typeof receiptItemFieldsSchema>> & {
  readonly id: ItemId;
  readonly claims: Readonly<Record<ParticipantId, boolean>>;
};

/** What a person writes to each of an item's fields, by its name: its decoded value. */
export type ItemFields = {
  readonly name: string;
  readonly en: string;
  readonly eur: Amount;
};

/**
 * Which of the participant colours a participant is shown in: a whole number of at least 0, read
 * through `numberOrZeroSchema`, so text such as `'3'` reads as 3. Anything else reads as 0.
 */
const colorIdxSchema = numberOrZeroSchema.pipe(z.number().int().min(0)).catch(0);

/** A participant's fields besides its id, read from what a device stored, each with its fallback. */
export const participantFieldsSchema = z
  .object({ name: storedTextSchema('Friend'), colorIdx: colorIdxSchema })
  .readonly();

/**
 * Where a participant is listed: after everyone with a lower order, and by id among those with the
 * same one, as two people who joined at the same moment on different phones may have. Read through
 * `numberOrZeroSchema`, so numeric text reads as its number, and anything else as 0. A missing or
 * null one, as a room stored before people had an order holds, reads as `null`, so the room can list
 * them by their colour, as it did then (#397).
 */
export const participantOrderSchema = numberOrZeroSchema
  .nullish()
  .transform((order) => order ?? null);

/** Someone splitting the bill. */
export type Participant = z.infer<typeof participantFieldsSchema> & { readonly id: ParticipantId };

/** The currency a bank charge is in, which totals show in when the room names no other. */
const BANK_CURRENCY = currencyCodeSchema.decode('USD');

/**
 * The currency a room's bank charge is in: its display currency when that converts the receipt, or
 * USD when it names none, or names the receipt's own currency.
 */
export function bankChargeCurrency({
  currency,
  displayCurrency,
}: {
  readonly currency: CurrencyCode;
  readonly displayCurrency: CurrencyCode | null;
}): CurrencyCode {
  return convertsTo(currency, displayCurrency) ? displayCurrency : BANK_CURRENCY;
}

/**
 * An amount in `code`, read from what a device stored as a `ParsedField`: `invalid`, keeping its text,
 * when it's past `code`'s limit.
 */
function storedAmountSchema(code: CurrencyCode) {
  return parsedFieldGenericSchema(amountSchema(code));
}

/** The receipt's currency, read from what a device stored: USD when there's none, or it doesn't decode. */
const storedCurrencySchema = currencyCodeSchema.catch(defaultCurrencyCode);

/** The display currency, read from what a device stored: `null`, none, when it doesn't decode. */
const storedDisplayCurrencySchema = currencyCodeSchema.nullable().catch(null);

/**
 * The room's details besides its bank charge, in a room whose currency is `code`, as
 * `roomMetaSchema` reads them.
 */
function roomMetaInSchema(code: CurrencyCode) {
  const amount = storedAmountSchema(code);
  // A negative tip, tax or service charge reads as `invalid`, as one past the limit does, so totals
  // count it as 0.
  const tip = parsedFieldGenericSchema(tipSchema(code));
  const charge = parsedFieldGenericSchema(chargeSchema(code));
  return z
    .object({
      title: storedTextSchema('European Receipt'),
      address: storedTextSchema(''),
      phone: parsedFieldGenericSchema(phoneSchema),
      website: parsedFieldGenericSchema(websiteSchema),
      purchasedAt: parsedFieldGenericSchema(purchasedAtSchema),
      mealType: storedTextSchema(''),
      // The printed total before tip. A room made before it was stored has none, read as `empty`.
      total: amount,
      // What the receipt adds on top of its items, split by each person's claims, not claimed.
      tax: charge,
      serviceCharge: charge,
      cardTipEur: tip,
      cashTipEur: tip,
      currency: storedCurrencySchema,
      displayCurrency: storedDisplayCurrencySchema,
      rate: rateSchema.nullable().catch(null),
      rateDate: parsedFieldGenericSchema(rateDateSchema),
    })
    .readonly();
}

/**
 * The room's details, read from what a device stored in its `meta` map. Reading never fails, and
 * keys the app doesn't know are left out:
 *
 * - **Free text with rules,** such as the website or an amount, reads as a `ParsedField`, which
 *   keeps text that doesn't decode, so the person can see and correct it.
 * - **An amount** is read against its currency, read first: the bank charge's is
 *   `bankChargeCurrency`, and the others' the receipt's, the tax and service charge included. One
 *   past that currency's limit reads as `invalid`, as when the currency changes to one with more
 *   decimals. A negative tip, tax or service charge reads as `invalid` too.
 * - **A currency** falls back: to USD for the receipt's, to `null`, none, for the display one.
 * - **The rate** is `null` when there's none, or it doesn't decode.
 * - **Other text** falls back to its default.
 */
export const roomMetaSchema = z
  .looseObject({ currency: storedCurrencySchema, displayCurrency: storedDisplayCurrencySchema })
  .transform((stored) =>
    Object.freeze({
      ...roomMetaInSchema(stored.currency).parse(stored),
      bankUsd: storedAmountSchema(bankChargeCurrency(stored)).parse(stored.bankUsd),
    }),
  );

/** The room's details, decoded. */
export type RoomMeta = z.output<typeof roomMetaSchema>;

/**
 * What a person writes to each room detail the app sets on its own, by name: its decoded value. The
 * printed total may be none, since 0 is a total.
 */
export type RoomMetaFields = {
  readonly title: string;
  readonly total: Amount | null;
  readonly tax: Amount;
  readonly serviceCharge: Amount;
  readonly cardTipEur: Amount;
  readonly cashTipEur: Amount;
  readonly bankUsd: Amount;
  readonly currency: CurrencyCode;
};

/**
 * Who the tax, service charge and tips go to when no participant claims an item priced above zero,
 * so no one has charges to split them by. The room has no setting for it yet, and splits evenly
 * among claimers.
 *
 * - **`evenAmongClaimers`:** evenly among the participants who claim any item, free items and
 *   discounts included. With no such participant, they're left unassigned.
 * - **`unassigned`:** they're left unassigned, and the room shows them as unclaimed.
 *
 * The owner chose both, and the default, for tips on #295, and may let a room choose between them
 * later. #352 split tax and service charge the same way.
 */
export type TipFallback = 'evenAmongClaimers' | 'unassigned';

/** Someone in the room with you, as your phone knows them. */
export type Person = {
  readonly id: string;
  readonly name: string;
  /** The colour they chose to be shown in, when they gave one. */
  readonly color?: string;
  /**
   * Who they are on the receipt, when their phone says so. Optional rather than `| undefined`,
   * since the room spreads it in only when it's there, as it does `color`.
   */
  readonly participantId?: ParticipantId;
};

/**
 * Who's in the room with you, as far as your phone can tell. `here` and `wereHere` are the other
 * people, not you, in the order they arrived.
 *
 * - **`opening`:** the room hasn't reached anyone yet, so it can't tell.
 * - **`online`:** the people here now.
 * - **`reconnecting`:** your phone has lost touch with the room for a moment; the people who were
 *   here a moment ago, as the room still counts them.
 * - **`offline`:** your phone has been out of touch for a while. The people who were here when it
 *   went offline, which no longer changes until it's back online.
 * - **`full`:** the room already has as many phones in it as it can hold, so it turned yours away.
 *   Your phone isn't in the room, so it can't tell who is.
 */
export type WhoIsHere =
  | { readonly status: 'opening' }
  | { readonly status: 'online'; readonly here: readonly Person[] }
  | { readonly status: 'reconnecting'; readonly here: readonly Person[] }
  | { readonly status: 'offline'; readonly wereHere: readonly Person[] }
  | { readonly status: 'full' };

/** Who's in the room with you once the room has let your phone in: any state but `full`. */
export type WhoIsHereLetIn = Exclude<WhoIsHere, { readonly status: 'full' }>;

/**
 * The people `whoIsHere` holds: here now, here a moment ago, or here when the room went offline.
 * Nobody while the room is opening or full, since your phone can't tell.
 */
export function peopleHeldBy(whoIsHere: WhoIsHere): readonly Person[] {
  switch (whoIsHere.status) {
    case 'opening':
    case 'full':
      return [];
    case 'online':
    case 'reconnecting':
      return whoIsHere.here;
    case 'offline':
      return whoIsHere.wereHere;
  }
}

/**
 * Which copy of the receipt your phone holds:
 *
 * - **`none`:** none yet. Your phone has never held this room, and the room hasn't sent it.
 * - **`saved`:** the copy your phone saved the last time it had the room, which the room hasn't
 *   brought up to date since it opened.
 * - **`current`:** the room's own, brought up to date since it opened.
 */
export type ReceiptCopy = 'none' | 'saved' | 'current';

/**
 * Everything a room shows: its details, participants and items, read from the room's document,
 * and which copy of it your phone holds and who's in the room with you, which the app tracks itself
 * rather than storing.
 */
export type RoomSnapshot = RoomMeta & {
  readonly participants: readonly Participant[];
  readonly items: readonly ReceiptItem[];
  readonly copy: ReceiptCopy;
  readonly whoIsHere: WhoIsHere;
};

/**
 * The id of the participant with this name, or `null` when the name has no letter or digit in any
 * script, so it names nobody.
 *
 * The id is `p-` and the name's words joined by hyphens. The name is first put in Unicode's NFKC
 * form and lower-cased, so the ways a keyboard can write the same letters (`é` as one character or
 * as `e` and an accent, fullwidth `Ｊ` or `J`, upper or lower case) give the same id. A word is a
 * letter or digit, in any script, and the letters, digits and combining marks that follow it, so
 * accents and the vowel signs of scripts such as Devanagari stay in their word. Every other
 * character separates words. So two names with the same words in the same order are the same
 * participant, whatever their case and whichever of those other characters sit between, before or
 * after the words.
 *
 * A participant stored before this rule keeps the id it was stored with, which may differ from
 * this; `findParticipant` still finds it by its name. One stored as `p-` isn't read at all, since
 * `participantIdSchema` refuses it.
 */
export function participantId(name: string): ParticipantId | null {
  const words = name
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
  return words !== null ? parseParticipantId(`p-${words.join('-')}`) : null;
}

/**
 * The participant this name stands for, if one is on the bill: the one whose id is the name's, or
 * whose own name gives the same id, which finds a participant stored under an older id rule.
 */
export function findParticipant<P extends Pick<Participant, 'id' | 'name'>>(
  participants: Iterable<P>,
  name: string,
): P | undefined {
  const id = participantId(name);
  if (id === null) return undefined;
  for (const participant of participants) {
    if (participant.id === id || participantId(participant.name) === id) return participant;
  }
  return undefined;
}
