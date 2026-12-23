import { z } from 'zod';

import { amountSchema, chargeSchema, rateSchema, tipSchema } from '@/domain/money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyCodeSchema,
  defaultCurrencyCode,
} from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import {
  type ParsedField,
  heldFieldGenericSchema,
  parsedFieldGenericSchema,
} from '@/utils/schemas/parsedFieldGeneric';
import { storedTextSchema } from '@/utils/schemas/storedText';

import { purchasedAtSchema } from './purchasedAt';
import { phoneSchema, websiteSchema } from './restaurantLinks';

// A person's id, made once, when the person is added: `urn:split:person:<uuid>` in the room's Yjs
// document, and 12 letters and digits in a shared room, from sharedRoomIds.ts. It's random rather
// than made from the name, so two people may share a name, and someone joining with the name of a
// person removed is someone new. The owner chose "Own random id per person" on #401.
const participantIdPattern =
  /^(?:urn:split:person:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[a-z0-9]{12})$/i;

/** What a person's id that holds a UUID starts with. */
export const PARTICIPANT_ID_PREFIX = 'urn:split:person:';

export const participantIdSchema = z
  .string()
  // No message of its own: the app reads only whether an id parses, never why it doesn't.
  .regex(participantIdPattern)
  .brand<'ParticipantId'>();

/** A participant id that has been checked. Only parsing, or `createParticipantId`, produces one. */
export type ParticipantId = z.infer<typeof participantIdSchema>;

/**
 * A new person's id, from the version 4 UUID `randomUUID` makes, such as
 * `() => crypto.randomUUID()` in the shell. Throws when it makes anything else.
 */
export function createParticipantId(randomUUID: () => string): ParticipantId {
  return participantIdSchema.parse(`${PARTICIPANT_ID_PREFIX}${randomUUID()}`);
}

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
 * An item's fields besides its id and claims, in a room whose currency is `code`, read from what a
 * device stored, each with its fallback, so reading never fails. Its price reads as `invalid` when it's
 * past `code`'s limit. Where it's listed isn't one of its fields: the room's `itemOrder` says. Each
 * call builds the schema afresh, so reading a room's items builds it once and reuses it.
 */
export function receiptItemFieldsSchema(code: CurrencyCode) {
  return z
    .object({
      name: storedTextSchema('Item'),
      en: storedTextSchema(''),
      eur: storedAmountSchema(code),
    })
    .readonly();
}

/** An item on the receipt, with each participant's claim on it. */
export type ReceiptItem = z.output<ReturnType<typeof receiptItemFieldsSchema>> & {
  readonly id: ItemId;
  readonly claims: Readonly<Record<ParticipantId, boolean>>;
};

/**
 * A participant's stored fields, read from what a device stored, each with its fallback: only
 * their name, as they typed it. Where they're listed, and their colour, come from the room's
 * `joinOrder`, not from their row.
 */
export const participantFieldsSchema = z.object({ name: storedTextSchema('Friend') }).readonly();

/** How many colours people are shown in, in turn, by where they joined. */
export const PARTICIPANT_COLOURS = 7;

/**
 * Someone splitting the bill. `name` is their name as they typed it; `number`, when it isn't
 * `null`, is shown after it, as in "Bob 2", since someone before them has the same name (#401).
 */
export type Participant = z.infer<typeof participantFieldsSchema> & {
  readonly id: ParticipantId;
  /** The number shown after their name, or `null` when nobody before them has the same name. */
  readonly number: number | null;
  /** Which of the participant colours they're shown in: where they joined, wrapped after 7. */
  readonly colorIdx: number;
};

/** A person's name as the room shows it, in plain text: their name, then their number, if any. */
export function shownName({ name, number }: Pick<Participant, 'name' | 'number'>): string {
  return number === null ? name : `${name} ${number}`;
}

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
 * How a detail that's a date is read from what's stored, given its codec: from the text
 * the Yjs room stores, or from the value itself, which a shared document holds.
 */
type FieldReader = <Out extends z.ZodType>(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- A zod schema has methods that change nothing, which this rule can't tell from ones that do.
  codec: z.ZodCodec<z.ZodString, Out>,
) => z.ZodType<ParsedField<z.output<Out>>>;

function fromText<Out extends z.ZodType>(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- As on `FieldReader`.
  codec: z.ZodCodec<z.ZodString, Out>,
): z.ZodType<ParsedField<z.output<Out>>> {
  return parsedFieldGenericSchema(codec);
}

function fromHeld<Out extends z.ZodType>(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- As on `FieldReader`.
  codec: z.ZodCodec<z.ZodString, Out>,
): z.ZodType<ParsedField<z.output<Out>>> {
  return heldFieldGenericSchema(codec.out);
}

/**
 * The currency the receipt is shown in, the rate to it, the day of that rate and the receipt's
 * currency the rate is from, read from the one plain object the room stores them in under
 * `exchange`, so they're always written together and never mix two phones' writes. Each field reads
 * with its fallback, and a value that isn't an object reads as no exchange.
 */
function storedExchangeSchema(field: FieldReader) {
  /** The exchange's fields, each read with its fallback. */
  const fields = z
    .object({
      // The receipt's currency the rate is from: `null`, none, when it's missing or doesn't decode.
      base: currencyCodeSchema.nullable().catch(null),
      currency: storedDisplayCurrencySchema,
      rate: rateSchema.nullable().catch(null),
      date: field(rateDateSchema),
    })
    .readonly();
  return fields.catch(() => fields.parse({}));
}

/**
 * Which tips the receipt recorded, which nobody changes, read from what the server stored as it made
 * the room. A room made before that was stored recorded none, so its tips can still be changed.
 */
export const tipsRecordedSchema = z
  .object({ cardTipEur: z.boolean().catch(false), cashTipEur: z.boolean().catch(false) })
  .readonly()
  .catch({ cardTipEur: false, cashTipEur: false });

/** Which tips the receipt recorded, by their names. */
export type TipsRecorded = z.output<typeof tipsRecordedSchema>;

/**
 * The room's details besides its bank charge, in a room whose currency is `code`, as
 * `roomMetaSchema` reads them.
 */
function roomMetaInSchema(code: CurrencyCode, field: FieldReader) {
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
      // Text wherever it's stored: nothing can freeze a `URL`, so no document holds one.
      website: parsedFieldGenericSchema(websiteSchema),
      purchasedAt: field(purchasedAtSchema),
      mealType: storedTextSchema(''),
      // The printed total before tip. A room made before it was stored has none, read as `empty`.
      total: amount,
      // What the receipt adds on top of its items, split by each person's claims, not claimed.
      tax: charge,
      serviceCharge: charge,
      cardTipEur: tip,
      cashTipEur: tip,
      tipsRecorded: tipsRecordedSchema,
      currency: storedCurrencySchema,
    })
    .readonly();
}

/**
 * The room's details, read from what a device stored in its `meta` map. Reading never fails, and
 * keys the app doesn't know are left out:
 *
 * - **Free text with rules,** such as the website or an amount, reads as a `ParsedField`, which
 *   keeps text that doesn't decode, so the person can see it.
 * - **An amount** is read against its currency, read first: the bank charge's is
 *   `bankChargeCurrency`, and the others' the receipt's, the tax and service charge included. One
 *   past that currency's limit reads as `invalid`. A negative tip, tax or service charge reads as
 *   `invalid` too.
 * - **A currency** falls back: to USD for the receipt's, to `null`, none, for the display one.
 * - **The display currency, rate and rate date** are read from the one `exchange` object. The rate
 *   is `null` when there's none, when it doesn't decode, or when it's from another currency than
 *   the receipt's now, as a room whose currency was changed before #499 may hold;
 *   its date is then empty too.
 * - **Other text** falls back to its default.
 */
function roomMetaSchemaReading(field: FieldReader) {
  return z
    .looseObject({ currency: storedCurrencySchema, exchange: storedExchangeSchema(field) })
    .transform((stored) => {
      const { base, currency: displayCurrency } = stored.exchange;
      // A rate from another currency than the receipt's now is no rate for it.
      const fromReceipt = base === stored.currency;
      const rate = fromReceipt ? stored.exchange.rate : null;
      const rateDate = fromReceipt ? stored.exchange.date : ({ kind: 'empty' } as const);
      const charged = bankChargeCurrency({ currency: stored.currency, displayCurrency });
      return Object.freeze({
        ...roomMetaInSchema(stored.currency, field).parse(stored),
        displayCurrency,
        rate,
        rateDate,
        bankUsd: storedAmountSchema(charged).parse(stored.bankUsd),
      });
    });
}

/** The room's details, read from what the Yjs room stores, where a date is text. */
export const roomMetaSchema = roomMetaSchemaReading(fromText);

/**
 * The room's details, read from what a shared document holds. As `roomMetaSchema` reads them, but
 * for the time of purchase and the rate's date: each is held as the value it is, and
 * as text only when somebody wrote one that didn't read as it.
 */
export const heldRoomMetaSchema = roomMetaSchemaReading(fromHeld);

/** The room's details, decoded. */
export type RoomMeta = z.output<typeof roomMetaSchema>;

/**
 * The amounts anyone can change once the room is made, by name: a tip the receipt didn't record, and
 * the bank charge. The rest of the receipt stays as the room was made with it (#499).
 */
export type ChangeableAmount = keyof TipsRecorded | 'bankUsd';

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
 * What makes two names the same name, or `null` when the name has no letter or digit in any script,
 * so it names nobody.
 *
 * It's the name's words, lower-cased and joined by hyphens. The name is first put in Unicode's NFKC
 * form, so the ways a keyboard can write the same letters (`é` as one character or as `e` and an
 * accent, fullwidth `Ｊ` or `J`, upper or lower case) give the same key. A word is a letter or
 * digit, in any script, and the letters, digits and combining marks that follow it, so accents and
 * the vowel signs of scripts such as Devanagari stay in their word. Every other character separates
 * words. So two names with the same words in the same order are the same name, whatever their case
 * and whichever of those other characters sit between, before or after the words.
 */
export function nameKey(name: string): string | null {
  const words = name
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
  return words !== null ? words.join('-') : null;
}

/**
 * The participant on the bill shown by this name, written any way `nameKey` counts as the same, or
 * `undefined` when nobody is, or the name has no letter or digit. "Bob" finds the first Bob, shown
 * without a number, and "Bob 2" the one shown as "Bob 2".
 */
export function findParticipant<P extends Pick<Participant, 'name' | 'number'>>(
  participants: Iterable<P>,
  name: string,
): P | undefined {
  const key = nameKey(name);
  if (key === null) return undefined;
  for (const participant of participants) {
    if (nameKey(shownName(participant)) === key) return participant;
  }
  return undefined;
}
