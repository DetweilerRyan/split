import { z } from 'zod';

import {
  MAX_RATE,
  MIN_TIP,
  RATE_PAST_LIMIT,
  CHARGE_NEGATIVE,
  TIP_NEGATIVE,
  chargeSchema,
  amountPastLimit,
  amountSchema,
  rateSchema,
  tipPastLimit,
  tipRefusal,
  tipSchema,
  withinLimit,
  zeroAmount,
} from '@/domain/money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyCodeSchema,
  currencyExponent,
  defaultCurrencyCode,
} from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { blankOrGenericSchema } from '@/utils/schemas/blankOrGeneric';

import { purchasedAtSchema } from './purchasedAt';
import {
  type TotalMismatch,
  addsTaxOrService,
  amountsAgainstTotal,
  totalMismatch,
} from './receiptTotal';
import { phoneSchema, websiteSchema } from './restaurantLinks';
import { MAX_ITEM_ID, bankChargeCurrency, itemIdSchema } from './roomSnapshot';

export const MAX_ITEMS = 200;
export const MAX_ROSTER = 50;
export const MAX_TEXT = 200;

// Every `error` below is a suffix: the MCP SDK prefixes the field path, as in `items.0.eur: <error>`.
function text(max = MAX_TEXT) {
  return z
    .string({ error: 'must be a string' })
    .max(max, { error: `must be at most ${max} characters` });
}

/**
 * Optional text with rules, up to `max` characters: blank text decodes to `''`, which means not
 * printed, and other text through `codec`, refusing the seed with `codec`'s message when it fails.
 */
function optionalText<T extends z.ZodCodec<z.ZodString, z.ZodType>>(max: number, codec: T) {
  return text(max).pipe(blankOrGenericSchema(codec)).optional();
}

/**
 * An amount of money, which an agent sends as a number. Its limit depends on the seed's currency,
 * so `amountsPastLimit` checks it, and the seed decodes it to an `Amount`, once the currency is
 * known. The tool's JSON Schema gives no range for it, since a range there can't depend on the
 * currency.
 */
const amount = z.number({ error: 'must be a finite number' });

/**
 * A tip, an amount of at least `MIN_TIP`, which the tool's JSON Schema gives as its `minimum`. Its
 * upper limit depends on the currency, so `amountsPastLimit` checks it, as it checks an amount.
 */
const tip = amount.min(MIN_TIP, { error: TIP_NEGATIVE });

/**
 * A tax or service charge: an amount of at least `MIN_TIP`, as a tip is, refused with its own
 * message, since the owner decided on #357 that neither is negative on a diner's receipt.
 */
const charge = amount.min(MIN_TIP, { error: CHARGE_NEGATIVE });

/** An exchange rate, which an agent sends as a number above 0, decoded to a `Rate`. */
const rate = z.codec(
  z
    // A schema's error is also its checks' unless they give their own, so it covers `positive`.
    .number({ error: 'must be a positive number' })
    .positive()
    .max(MAX_RATE, { error: RATE_PAST_LIMIT }),
  rateSchema.out,
  { decode: (number) => rateSchema.decode(number), encode: (decoded) => decoded },
);
/** An item's id, read on its own to find duplicates even when the rest of the item is invalid. */
const withId = z.object({ id: z.string() });
const UNIQUE_IDS = 'give each item its own id, such as item-0, item-1, … in printed order';

/**
 * Why an item's id is refused when an earlier item has it: as written, or as an empty id reads,
 * `item-<index>`. It says how to fix the seed, for an agent calling the MCP tool to correct it.
 */
function duplicateIdMessage(
  id: string,
  empty: boolean,
  first: { readonly index: number; readonly empty: boolean },
): string {
  const earlier = first.empty
    ? `items[${first.index}], whose empty id is read as "${id}",`
    : `items[${first.index}]`;
  return empty
    ? `is empty, so it is read as "${id}", which ${earlier} already uses; ${UNIQUE_IDS}`
    : `"${id}" is duplicated: ${earlier} already uses it; ${UNIQUE_IDS}`;
}

/**
 * `schema`, readonly: its type is readonly and the value it parses is frozen. JSON Schema would
 * mark it `readOnly`, which tells a client not to send it, so the MCP tool's schema leaves that out.
 */
function immutable<T extends z.ZodType>(schema: T) {
  return schema.readonly().meta({ readOnly: undefined });
}

/** The items as an agent writes them, each id as written: an empty one is filled in on decoding. */
const writtenItems = immutable(
  z
    .array(
      immutable(
        z.object(
          {
            // An empty id is read as `item-<index>`, as `seedItems` decodes it.
            id: text(MAX_ITEM_ID)
              .pipe(z.union([itemIdSchema, z.literal('')]))
              .describe('Sequential unique ID in printed order: item-0, item-1, ...'),
            name: text().describe(
              'Item text as printed on the receipt. Multi-quantity items are suffixed "(1/2)", "(2/2)".',
            ),
            en: text().describe(
              'English translation or concise explanation; repeat the name for English receipts.',
            ),
            eur: amount.describe(
              'Price of a SINGLE unit in the receipt currency (field name is historical). Use numbers, not formatted strings.',
            ),
          },
          { error: 'must be an object' },
        ),
      ),
      { error: 'must be an array' },
    )
    .min(1, { error: 'must have at least one entry, since a room needs an item to split' })
    .max(MAX_ITEMS, { error: `must have at most ${MAX_ITEMS} entries` })
    .describe(
      "Receipt lines in printed order. CRITICAL: unroll quantities > 1 into separate 1x entries at the unit price. When the unit price doesn't divide the line's printed amount evenly, put the leftover on its last entry, so each line's entries add up to its printed amount. Enter each discount, deposit and cash-rounding line as an item, with a negative eur for one that takes money off. Never enter tax or a service charge as an item: they go in tax and serviceCharge. Never add a subtotal, or VAT already in the prices, as an item. The sum of eur, plus tax and serviceCharge, must equal total.",
    )
    // `when` keeps this running alongside per-item type errors, as the old validator did.
    .check(
      z.superRefine(
        (items, ctx) => {
          if (!Array.isArray(items)) return;
          // Each id as `seedItems` decodes it, with the index of the item that first has it.
          const seen = new Map<string, { readonly index: number; readonly empty: boolean }>();
          items.forEach((item, index) => {
            const written = withId.safeParse(item).data?.id;
            if (written === undefined) return;
            const empty = written === '';
            const id = empty ? `item-${index}` : written;
            const first = seen.get(id);
            if (first === undefined) {
              seen.set(id, { index, empty });
              return;
            }
            ctx.addIssue({
              code: 'custom',
              path: [index, 'id'],
              message: duplicateIdMessage(id, empty, first),
            });
          });
        },
        { when: () => true },
      ),
    ),
);

/** An item of a decoded seed, whose id is never empty. */
const seedItem = immutable(
  z.object({ id: itemIdSchema, name: z.string(), en: z.string(), eur: z.number() }),
);

/**
 * The receipt's items, decoded from `writtenItems`, with an empty id read as `item-<index>`, as
 * before ids had a type. They encode as they are, each id filled in. zod types what encoding gets
 * as `seedItem`'s input, a plain id and price, so it reads each again for its type.
 */
const seedItems = z.codec(writtenItems, immutable(z.array(seedItem)), {
  decode: (items) =>
    items.map((item, index) =>
      item.id !== ''
        ? { ...item, id: item.id }
        : { ...item, id: itemIdSchema.parse(`item-${index}`) },
    ),
  encode: (items) => items.map((item) => ({ ...item, id: itemIdSchema.parse(item.id) })),
});

/** A seed's currencies: no currency is USD. */
type SeedCurrencies = {
  readonly currency?: CurrencyCode | undefined;
  readonly displayCurrency?: CurrencyCode | undefined;
};

/** Whether `seed`'s display currency, if it has one, converts its receipt currency. */
function convertsOrNone(seed: SeedCurrencies): boolean {
  return (
    seed.displayCurrency === undefined ||
    convertsTo(seed.currency ?? defaultCurrencyCode, seed.displayCurrency)
  );
}

/**
 * `seed` without its display currency when that's the receipt's own currency, which is USD when the
 * seed names none.
 */
function withoutOwnDisplayCurrency<T extends SeedCurrencies>(seed: T): Omit<T, 'displayCurrency'> {
  if (convertsOrNone(seed)) return seed;
  const { displayCurrency: _own, ...rest } = seed;
  return rest;
}

/** `amount` as an agent reads it, with its currency's decimals and code, such as `16.50 EUR`. */
function moneyText(amount: number, currency: CurrencyCode): string {
  return `${amount.toFixed(currencyExponent(currency))} ${currency}`;
}

/** What an agent does when the items add up to less than the total: a line is missing. */
const ITEMS_SHORT =
  'find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item';

/**
 * What an agent does when the items add up to more than the total: a line is extra. With a tax or
 * service charge, the tax may be VAT already in the prices, so it says to set that to 0.
 */
function itemsOver(hasTaxOrService: boolean): string {
  const tax = hasTaxOrService ? ', or set tax to 0 if it is that VAT' : '';
  return `remove a subtotal, VAT already in the prices or a line counted twice${tax}, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line`;
}

/**
 * What a seed's sum is of, in its refusal: the items, and its tax and service charge when it has
 * either.
 */
function sumOf(hasTaxOrService: boolean): string {
  return hasTaxOrService ? 'the items, tax and service charge' : 'the items';
}

/**
 * Why a seed's total is refused, saying by how much its items miss it, and what to change, by
 * whether they add up to less or more, so an agent can correct the seed and call again.
 */
function totalMismatchMessage(
  { itemsSum, total, difference, short }: TotalMismatch,
  currency: CurrencyCode,
  hasTaxOrService: boolean,
): string {
  const gap = `${moneyText(Math.abs(difference), currency)} ${short ? 'less' : 'more'}`;
  return `is ${moneyText(total, currency)}, but ${sumOf(hasTaxOrService)} add up to ${moneyText(itemsSum, currency)}, ${gap}; ${short ? ITEMS_SHORT : itemsOver(hasTaxOrService)}`;
}

/**
 * Why a seed is refused when its items, tax and service charge don't add up to its total, as
 * `totalMismatch` decides, or `null` when they do.
 */
function totalProblem(
  seed: Pick<
    ReturnType<typeof withAmounts>,
    'currency' | 'items' | 'tax' | 'serviceCharge' | 'total'
  >,
): string | null {
  const currency = seed.currency ?? defaultCurrencyCode;
  const lines = {
    items: seed.items.map(({ eur }) => eur),
    tax: seed.tax ?? zeroAmount,
    serviceCharge: seed.serviceCharge ?? zeroAmount,
  };
  const mismatch = totalMismatch(amountsAgainstTotal(lines), seed.total, currency);
  if (mismatch === null) return null;
  return totalMismatchMessage(mismatch, currency, addsTaxOrService(lines, currency));
}

/** A currency a seed names, decoded, USD when it names none, or `undefined` when it doesn't decode. */
function seedCurrency(written: unknown): CurrencyCode | undefined {
  return written === undefined ? defaultCurrencyCode : currencyCodeSchema.safeParse(written).data;
}

/** A seed's amount, where it is in the seed, the currency it's in, and whether it's a tip. */
type SeedAmount = {
  readonly value: unknown;
  readonly path: readonly (string | number)[];
  readonly currency: CurrencyCode;
  /** `atLeastZero` for a tip, tax or service charge, `amount` for any other. */
  readonly kind: 'amount' | 'atLeastZero';
};

/**
 * The seed's amounts, each with its currency: the bank charge's is `bankChargeCurrency`, and the
 * others' the receipt's. It reads the seed defensively, since it may hold values that didn't
 * decode, and leaves out an amount whose currency doesn't decode.
 */
function seedAmounts(seed: Readonly<Record<string, unknown>>): readonly SeedAmount[] {
  const currency = seedCurrency(seed.currency);
  if (currency === undefined) return [];
  const displayCurrency = seedCurrency(seed.displayCurrency);
  const bank: readonly SeedAmount[] =
    displayCurrency === undefined
      ? []
      : [
          {
            value: seed.bankUsd,
            path: ['bankUsd'],
            currency: bankChargeCurrency({
              currency,
              displayCurrency: seed.displayCurrency === undefined ? null : displayCurrency,
            }),
            kind: 'amount',
          },
        ];
  const items: unknown = seed.items;
  return [
    ...bank,
    { value: seed.total, path: ['total'], currency, kind: 'amount' },
    ...(['tax', 'serviceCharge', 'cardTipEur', 'cashTipEur'] as const).map((field): SeedAmount => ({
      value: seed[field],
      path: [field],
      currency,
      kind: 'atLeastZero',
    })),
    ...(Array.isArray(items) ? items : []).map((item: unknown, index): SeedAmount => ({
      value: typeof item === 'object' && item !== null && 'eur' in item ? item.eur : undefined,
      path: ['items', index, 'eur'],
      currency,
      kind: 'amount',
    })),
  ];
}

/**
 * Why `value`, a seed's amount of `kind` in `currency`, is past its currency's limit, or `null`
 * when it isn't. A negative tip, tax or service charge is left to its field's own check, which
 * names it.
 */
function pastLimit(value: number, currency: CurrencyCode, kind: SeedAmount['kind']) {
  switch (kind) {
    case 'amount':
      return withinLimit(value, currency) ? null : amountPastLimit(currency);
    case 'atLeastZero':
      return tipRefusal(value, currency) === 'pastLimit' ? tipPastLimit(currency) : null;
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

/**
 * Each of the seed's amounts that's past its currency's limit, with why, naming the field, such as
 * `items.3.eur`. An amount that isn't a finite number is left to its field's own check.
 */
function amountsPastLimit(
  seed: Readonly<Record<string, unknown>>,
): readonly { readonly path: readonly (string | number)[]; readonly message: string }[] {
  return seedAmounts(seed).flatMap(({ value, path, currency, kind }) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return [];
    const message = pastLimit(value, currency, kind);
    return message === null ? [] : [{ path, message }];
  });
}

/** The seed's fields, each decoded through its codec, as an agent writes them. */
const writtenSeed = immutable(
  z.object({
    title: text().describe(
      'Restaurant or receipt title. Use the merchant name, or "Receipt" if unknown.',
    ),
    address: text()
      .optional()
      .describe('Restaurant street address as printed on the receipt. Omit when not printed.'),
    phone: optionalText(64, phoneSchema).describe(
      'Restaurant phone number as printed, with at least one digit. Omit when not printed.',
    ),
    website: optionalText(MAX_TEXT, websiteSchema).describe(
      'Restaurant website as printed, such as daenzoal29.com or https://daenzoal29.com/menu. Omit when no website is printed, such as when only an email, a social handle, a phone number or an IP address is.',
    ),
    purchasedAt: optionalText(32, purchasedAtSchema).describe(
      'When the meal was paid, the local time printed on the receipt, converted from the printed form to YYYY-MM-DDTHH:MM (or YYYY-MM-DD if no time). Omit when not printed.',
    ),
    mealType: text(64)
      .optional()
      .describe(
        'Short agent-inferred label for the occasion, e.g. "Dinner", "Birthday dinner", "Thanksgiving lunch". Omit when there is no basis for a guess.',
      ),
    total: amount.describe(
      "The grand total printed on the receipt, before any tip, in the receipt currency: the amount the receipt's own lines add up to, any cash rounding included. Enter discounts, deposits and rounding lines as items, so the items, tax and serviceCharge add up to it.",
    ),
    tax: charge
      .optional()
      .describe(
        'Tax the receipt adds on top of the item prices, in the receipt currency, all tax lines added together, never negative. It is split in proportion to what each person claims. Omit it, or use 0, when the prices include tax, such as VAT already in European prices, or when none is printed. Enter a refund or reversal as an item with a negative eur.',
      ),
    serviceCharge: charge
      .optional()
      .describe(
        'Service charge the receipt adds, such as a printed gratuity or service line, in the receipt currency, all such lines added together, never negative. It is split in proportion to what each person claims. Never put a tip the diners added here: use cardTipEur or cashTipEur. Omit it, or use 0, when none is printed. Enter a refund or reversal as an item with a negative eur.',
      ),
    cardTipEur: tip.describe(
      'Tip paid by card, in the receipt currency, never negative. Use 0 when unknown.',
    ),
    cashTipEur: tip.describe(
      'Tip paid in cash, in the receipt currency, never negative. Use 0 when unknown.',
    ),
    bankUsd: amount.describe(
      'Bank/card charge in the display currency (USD when displayCurrency is omitted or equals currency). Overrides rate when set. Use 0 when unknown.',
    ),
    currency: currencyCodeSchema
      .optional()
      .describe(
        'ISO 4217 code printed on the receipt (EUR, JPY, KWD, ...). Omitted means USD. Ask the user if it cannot be determined.',
      ),
    displayCurrency: currencyCodeSchema
      .optional()
      .describe(
        'ISO 4217 code that participant shares are converted to. Only set when the user supplies it. A code equal to currency is read as omitted.',
      ),
    rate: rate
      .optional()
      .describe(
        '1 receipt-currency unit in the display currency. Never invent a rate; omit unless the user supplies one.',
      ),
    rateDate: optionalText(32, rateDateSchema).describe('Date of the rate, YYYY-MM-DD.'),
    roster: immutable(
      z
        .array(text(), { error: 'must be an array of strings' })
        .max(MAX_ROSTER, { error: `must have at most ${MAX_ROSTER} entries` })
        .describe('Participant names. Use [] when unknown.'),
    ),
    items: seedItems,
  }),
);

/**
 * `writtenSeed`, refusing each amount past its currency's limit. `when` keeps the check running
 * alongside other fields' errors, so an agent hears of every problem at once.
 */
const writtenSeedWithinLimits = writtenSeed.check(
  z.superRefine(
    (seed, ctx) => {
      amountsPastLimit(seed).forEach(({ path, message }) =>
        ctx.addIssue({ code: 'custom', path: [...path], message }),
      );
    },
    { when: () => true },
  ),
);

/**
 * `seed` with each amount decoded to an `Amount` in its currency, a tip through `tipSchema` and a
 * tax or service charge through `chargeSchema`,
 * frozen as `writtenSeed` freezes it. `writtenSeedWithinLimits` has already refused a seed with an
 * amount past its currency's limit, or a negative tip, tax or service charge.
 */
function withAmounts(seed: z.output<typeof writtenSeed>) {
  const currency = seed.currency ?? defaultCurrencyCode;
  const amount = amountSchema(currency);
  const tipIn = tipSchema(currency);
  const chargeIn = chargeSchema(currency);
  const bankCurrency = bankChargeCurrency({
    currency,
    displayCurrency: seed.displayCurrency ?? null,
  });
  const { tax, serviceCharge, ...rest } = seed;
  return Object.freeze({
    ...rest,
    total: amount.decode(seed.total),
    // A seed without tax or a service charge decodes without them, so it encodes back to itself.
    ...(tax === undefined ? {} : { tax: chargeIn.decode(tax) }),
    ...(serviceCharge === undefined ? {} : { serviceCharge: chargeIn.decode(serviceCharge) }),
    cardTipEur: tipIn.decode(seed.cardTipEur),
    cashTipEur: tipIn.decode(seed.cashTipEur),
    bankUsd: amountSchema(bankCurrency).decode(seed.bankUsd),
    items: Object.freeze(
      seed.items.map((item) => Object.freeze({ ...item, eur: amount.decode(item.eur) })),
    ),
  });
}

/**
 * Single source of truth for the receipt seed, and the input schema (with descriptions) of the MCP
 * `create_receipt_room` tool. It decodes each value with rules through the codec the room reads it
 * with, and refuses a seed holding one that doesn't decode. It encodes a seed for the room's
 * document, through `seedUpdate`. A display currency equal to the receipt currency decodes as none,
 * as the owner decided on #262, and encoding refuses a seed holding one, which wouldn't decode back
 * to itself. It refuses a seed whose items, tax and service charge don't add up to its total, or
 * that has no items, as #235 decided, with tax and service charge apart from the items. It refuses
 * an amount past its currency's limit, `maxAmount`, naming the field, a negative tip, as #304
 * decided, and a negative tax or service charge, as #357 decided.
 */
export const receiptSeedSchema = z.codec(
  writtenSeedWithinLimits,
  // Only `writtenSeedWithinLimits` makes the value decoding checks here, each amount against its
  // currency's limit included, and encoding hands it on to `writtenSeedWithinLimits`, which checks
  // every field; so this checks only the other rules between fields: the currencies, and the items
  // against the total.
  immutable(
    z
      .custom<ReturnType<typeof withAmounts>>(
        (value) => typeof value === 'object' && value !== null,
        { error: 'must be an object' },
      )
      .refine(convertsOrNone, { error: 'displayCurrency must differ from currency' })
      .superRefine((seed, ctx) => {
        const message = totalProblem(seed);
        if (message !== null) ctx.addIssue({ code: 'custom', path: ['total'], message });
      }),
  ),
  { decode: (seed) => withoutOwnDisplayCurrency(withAmounts(seed)), encode: (seed) => seed },
);

export type ReceiptSeed = z.infer<typeof receiptSeedSchema>;
