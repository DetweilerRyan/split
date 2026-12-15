import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  MAX_RATE,
  RATE_PAST_LIMIT,
  CHARGE_NEGATIVE,
  TIP_NEGATIVE,
  amountPastLimit,
  maxAmount,
  tipPastLimit,
} from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';

import { MAX_ITEMS, MAX_ROSTER, MAX_TEXT, receiptSeedSchema } from './receiptSeed';
import { formatSeedIssues, seedProblems as problems } from './seedIssues.testing';

/** A seed as it's given, before decoding: its stored form is one of these too. */
type WrittenSeed = z.input<typeof receiptSeedSchema>;

/** A value as an agent may write it, and as the seed stores it once decoded and encoded. */
type Pair<T> = { readonly written: T; readonly stored: T };

/** Text up to `max` UTF-16 units: printable ASCII, or any code point, astral ones included. */
function text(max = MAX_TEXT) {
  return fc.oneof(
    fc.string({ maxLength: max }),
    fc.string({ maxLength: Math.floor(max / 2), unit: 'binary' }),
  );
}

/** A value that's stored as it's written. */
function same<T>(arbitrary: fc.Arbitrary<T>): fc.Arbitrary<Pair<T>> {
  return arbitrary.map((value) => ({ written: value, stored: value }));
}

/** A white space character a value may be written with around it. */
const whiteSpace = fc.constantFrom(' ', '\t', '\n');

/** White space a value may be written with around it, which it's stored without. */
const padding = fc.string({ unit: whiteSpace, maxLength: 3 });

/**
 * `pair`'s written text with white space around it, up to 3 units a side and `max` units in all,
 * so the field's limit doesn't refuse it.
 */
function paddedPair(pair: fc.Arbitrary<Pair<string>>, max: number): fc.Arbitrary<Pair<string>> {
  return pair.chain(({ written, stored }) => {
    const around = fc.string({
      unit: whiteSpace,
      maxLength: Math.min(3, Math.floor((max - written.length) / 2)),
    });
    return fc
      .tuple(around, around)
      .map(([before, after]) => ({ written: `${before}${written}${after}`, stored }));
  });
}

/** `arbitrary`'s text, written with white space around it, up to `max` units in all. */
function padded(arbitrary: fc.Arbitrary<string>, max: number): fc.Arbitrary<Pair<string>> {
  return paddedPair(same(arbitrary), max);
}

/** Blank text, which means not printed, and is stored as `''`. */
const blank = padding.map((written) => ({ written, stored: '' }));

/** The limit of an amount in `code`, decoded. */
function limitIn(code: string): number {
  return maxAmount(currencyCodeSchema.decode(code));
}

/** An amount up to `limit` either way, stored without the sign of minus zero. */
function amount(limit: number) {
  return fc
    .double({ min: -limit, max: limit, noNaN: true })
    .map((value) => ({ written: value, stored: value === 0 ? 0 : value }));
}

/** A tip from 0 to `limit`, minus zero included, stored as 0. */
function tip(limit: number) {
  return fc
    .oneof(fc.constant(-0), fc.double({ min: 0, max: limit, noNaN: true }))
    .map((value) => ({ written: value, stored: value === 0 ? 0 : value }));
}

/** Currency codes the schema accepts, in the cases a receipt or an agent might write them. */
const currency = fc.constantFrom(
  { written: 'USD', stored: 'USD' },
  { written: 'EUR', stored: 'EUR' },
  { written: 'jpy', stored: 'JPY' },
  { written: 'Chf', stored: 'CHF' },
  { written: 'kwd', stored: 'KWD' },
);

/** `code` written in any mix of cases. */
function anyCase(code: string): fc.Arbitrary<string> {
  return fc
    .array(fc.boolean(), { minLength: code.length, maxLength: code.length })
    .map((upper) =>
      [...code].map((c, i) => (upper[i] === true ? c.toUpperCase() : c.toLowerCase())).join(''),
    );
}

/**
 * A seed's receipt currency, and a display currency that's the same, each in any case: the receipt
 * currency is left out when it's USD, which a seed naming none is in.
 */
const ownDisplayCurrency = fc.constantFrom('USD', 'EUR', 'JPY', 'KWD').chain((code) =>
  fc.record({
    code: fc.constant(code),
    currency: code === 'USD' ? fc.option(anyCase(code), { nil: undefined }) : anyCase(code),
    displayCurrency: anyCase(code),
  }),
);

/** `value` written with at least `width` digits. */
function digits(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/** How many days `month` has in `year`, in the ISO calendar. */
function daysIn(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** A day's year, month and day of the month. */
type Day = { readonly year: number; readonly month: number; readonly day: number };

/** A day the calendar has, in a year from 0001 to 9999, month ends and 29 February included. */
const calendarDay = fc
  .record({
    year: fc.integer({ min: 1, max: 9999 }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 31 }),
  })
  .map(({ year, month, day }): Day => ({ year, month, day: Math.min(day, daysIn(year, month)) }));

/** `day` as ISO 8601 writes it, `YYYY-MM-DD`. */
function isoText({ year, month, day }: Day): string {
  return `${digits(year, 4)}-${digits(month)}-${digits(day)}`;
}

/** A day as ISO 8601 writes it, `YYYY-MM-DD`, in a year from 0001 to 9999. */
const isoDay = calendarDay.map(isoText);

/** A time to the minute, `HH:MM`. */
const minute = fc
  .record({ hour: fc.integer({ min: 0, max: 23 }), minute: fc.integer({ min: 0, max: 59 }) })
  .map(({ hour, minute: m }) => `${digits(hour)}:${digits(m)}`);

/** Seconds after the minutes, with a fraction of up to three digits or none. */
const seconds = fc
  .tuple(
    fc.integer({ min: 0, max: 59 }),
    fc.oneof(fc.constant(''), fc.stringMatching(/^\.\d{1,3}$/)),
  )
  .map(([second, fraction]) => `:${digits(second)}${fraction}`);

/** A UTC offset, `+HH:MM` or `-HH:MM`. */
const offset = fc.stringMatching(/^[+-](0\d|1[0-4]):[0-5]\d$/);

/** What a purchase time may have after its minutes, which it's stored without. */
const afterMinutes = fc.oneof(
  fc.constant(''),
  fc
    .tuple(fc.oneof(fc.constant(''), seconds), fc.oneof(fc.constant(''), fc.constant('Z'), offset))
    .map((parts) => parts.join('')),
  fc.constantFrom('[Europe/Rome]', '[+01:00]'),
);

/**
 * A purchase time: a day, or a day and a time with a `T` or a space between them, and anything
 * after the minutes, such as seconds, a fraction or an offset, which it's stored without.
 */
const purchasedAt = fc.oneof(
  blank,
  padded(isoDay, 32),
  paddedPair(
    fc
      .record({
        day: isoDay,
        separator: fc.constantFrom('T', ' '),
        time: minute,
        after: afterMinutes,
      })
      .map(({ day, separator, time, after }) => ({
        written: `${day}${separator}${time}${after}`,
        stored: `${day}T${time}`,
      })),
    32,
  ),
);

/**
 * One label of a host name: letters and digits in any case, with single hyphens between them, or
 * letters outside ASCII. Two hyphens together could start `xn--`, an encoded label, and a host
 * with one that doesn't decode, such as `café.xn--a.com`, isn't a URL.
 */
const hostLabel = fc.oneof(
  fc.stringMatching(/^[a-zA-Z0-9]{1,8}(-[a-zA-Z0-9]{1,8}){0,2}$/),
  fc.constantFrom('café', 'pizzería', 'ресторан'),
);

/** A host: a domain, with `www.` or without. */
const host = fc
  .tuple(
    fc.constantFrom('', 'www.', 'WWW.'),
    fc.array(hostLabel, { minLength: 1, maxLength: 3 }),
    fc.constantFrom('.com', '.hr', '.it', '.co.uk', '.COM', '.Restaurant'),
  )
  .map(([www, labels, tld]) => `${www}${labels.join('.')}${tld}`);

/**
 * An IP address, which a website never is (#219), in each form the URL parser reads as one: four
 * numbers, fewer or in hexadecimal, digits alone, or IPv6 in brackets.
 */
const ipHost = fc.oneof(
  fc.ipV4(),
  fc.ipV4Extended(),
  fc.nat().map(String),
  fc.ipV6().map((ip) => `[${ip}]`),
);

/**
 * A website: a host with a scheme in any case or none, and any of a port, a path, a query and a
 * fragment.
 */
const website = fc.oneof(
  blank,
  padded(
    fc
      .tuple(
        fc.constantFrom('', 'https://', 'http://', 'HTTPS://', 'Http://', 'hTtPs://'),
        host,
        fc.oneof(
          fc.constant(''),
          fc.integer({ min: 0, max: 65535 }).map((port) => `:${port}`),
        ),
        fc
          .array(fc.stringMatching(/^[A-Za-z0-9._~-]{0,12}$/), { maxLength: 3 })
          .map((segments) => segments.map((segment) => `/${segment}`).join('')),
        fc.oneof(
          fc.constant(''),
          fc.stringMatching(/^\?[a-z]{1,8}=[A-Za-z0-9]{0,8}(&[a-z]{1,8}=[A-Za-z0-9]{0,8})?$/),
        ),
        fc.oneof(fc.constant(''), fc.stringMatching(/^#[A-Za-z0-9-]{0,10}$/)),
      )
      .map((parts) => parts.join('')),
    MAX_TEXT,
  ),
);

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
/** Marks a phone number may be printed with, between or around its digits. */
const PHONE_MARKS = '+-./()#*,';

/** A character a phone number may start or end with: any it's printed with but a space. */
const phoneEdge = fc.constantFrom(...LETTERS, ...DIGITS, ...PHONE_MARKS);
/** Characters a phone number may be printed with, spaces included. */
const phoneMiddle = fc.string({
  unit: fc.constantFrom(...LETTERS, ...DIGITS, ...PHONE_MARKS, ' '),
  maxLength: 20,
});

/**
 * A phone number as printed: at least one digit, with letters, spaces, dots, dashes, brackets and
 * a `+` anywhere around it, as in `1-800-FLOWERS` or `+385 (1) 234.5678`.
 */
const phone = fc.oneof(
  blank,
  padded(
    fc
      .tuple(
        fc.oneof(
          fc.constant(''),
          fc.tuple(phoneEdge, phoneMiddle).map((parts) => parts.join('')),
        ),
        fc.constantFrom(...DIGITS),
        fc.oneof(
          fc.constant(''),
          fc.tuple(phoneMiddle, phoneEdge).map((parts) => parts.join('')),
        ),
      )
      .map((parts) => parts.join('')),
    64,
  ),
);

/** A day as ISO 8601 writes it: `YYYY-MM-DD`, `YYYYMMDD`, or `+00YYYY-MM-DD`, stored as the first. */
const rateDay = fc
  .tuple(
    calendarDay,
    fc.constantFrom(
      isoText,
      ({ year, month, day }: Day) => `${digits(year, 4)}${digits(month)}${digits(day)}`,
      ({ year, month, day }: Day) => `+${digits(year, 6)}-${digits(month)}-${digits(day)}`,
    ),
  )
  .map(([day, write]) => ({ written: write(day), stored: isoText(day) }));

/** A time of day as ISO 8601 writes it: to the hour, the minute, the second or a fraction. */
const rateTime = fc.oneof(
  minute.map((time) => time.slice(0, 2)),
  minute.map((time) => time.replace(':', '')),
  fc.tuple(minute, fc.oneof(fc.constant(''), seconds)).map(([time, after]) => `${time}${after}`),
);

/**
 * A rate date: any ISO 8601 form of a day, alone, with an annotation or none, or with a time after
 * a `T`, a `t` or a space, and an offset or none. It's stored as its day, `YYYY-MM-DD`.
 */
const rateDate = fc.oneof(
  blank,
  paddedPair(
    fc.oneof(
      fc
        .tuple(rateDay, fc.constantFrom('', '[Europe/Rome]', '[u-ca=iso8601]', '[!u-ca=iso8601]'))
        .map(([day, annotation]) => ({ ...day, written: `${day.written}${annotation}` })),
      fc
        .tuple(rateDay, fc.constantFrom('T', 't', ' '), rateTime, fc.oneof(fc.constant(''), offset))
        .map(([day, separator, time, zone]) => ({
          ...day,
          written: `${day.written}${separator}${time}${zone}`,
        })),
    ),
    32,
  ),
);

// No written id starts `item-`, which an empty id is stored as followed by its position, so ids
// that differ as written differ as stored too. The capital keeps the id's length.
const itemId = text(64).map((id) => (id.startsWith('item-') ? `I${id.slice(1)}` : id));

/** KWD's limit, the least of the currencies `currency` gives. */
const LEAST_LIMIT = limitIn('KWD');

const item = fc.record({ id: itemId, name: text(), en: text(), eur: amount(LEAST_LIMIT) });

/** The decimals ISO 4217 gives each code `currency` generates, and USD, which no code means. */
const EXPONENTS: Readonly<Record<string, number>> = { USD: 2, EUR: 2, JPY: 0, CHF: 2, KWD: 3 };

/**
 * An amount that counts as `minor` minor units of a currency with `exponent` decimals, written with
 * a fraction of a minor unit or none, such as 3.333 EUR for 333 cents, and minus zero for none.
 */
function minorAmount(
  minor: number,
  exponent: number,
  fractions: fc.Arbitrary<number>,
): fc.Arbitrary<Pair<number>> {
  return fractions.map((fraction) => {
    const value = minor === 0 ? fraction / 10 ** exponent : (minor + fraction) / 10 ** exponent;
    return { written: value, stored: value === 0 ? 0 : value };
  });
}

/**
 * Items whose ids, as they're stored, are all different: an empty one is stored by its place. Each
 * counts as whole minor units of a currency with `exponent` decimals, discounts below 0 included,
 * and `minor` is their sum. Each is at most 1e12 minor units either way, or less, so that the most
 * items `count` allows add up to half of `limit`, the currency's, at most, leaving the total room
 * to miss them.
 */
function items(
  count: { readonly minLength: number; readonly maxLength: number },
  exponent: number,
  limit: number,
  fractions: fc.Arbitrary<number>,
) {
  const most = Math.min(1e12, Math.floor((limit * 10 ** exponent) / (2 * count.maxLength)));
  return fc
    .uniqueArray(
      fc.record({
        id: itemId,
        name: text(),
        en: text(),
        minor: fc.integer({ min: -most, max: most }),
      }),
      { selector: (i) => i.id, ...count },
    )
    .chain((list) =>
      fc.tuple(...list.map(({ minor }) => minorAmount(minor, exponent, fractions))).map((eurs) => {
        const priced = list.map(({ minor: _minor, ...i }, index) => ({ ...i, eur: eurs[index] }));
        return {
          minor: list.reduce((sum, { minor }) => sum + minor, 0),
          pair: {
            written: priced.map((i) => ({ ...i, eur: i.eur?.written })),
            stored: priced.map((i, index) => ({
              ...i,
              id: i.id !== '' ? i.id : `item-${index}`,
              eur: i.eur?.stored,
            })),
          },
        };
      }),
    );
}

/**
 * A tax and a service charge, each left out or counting as whole minor units of a currency with
 * `exponent` decimals, 0 or more, as a seed allows, up to an eighth of `limit`, the currency's, so
 * both together leave the total room. `minor` is their sum.
 */
function addedCharges(exponent: number, limit: number, fractions: fc.Arbitrary<number>) {
  const most = Math.min(1e12, Math.floor((limit * 10 ** exponent) / 8));
  // A fraction of a minor unit that never takes a charge of 0 below it, minus zero kept.
  const upward = fractions.map((fraction) => (fraction === 0 ? fraction : Math.abs(fraction)));
  const charge = fc
    .integer({ min: 0, max: most })
    .chain((minor) => minorAmount(minor, exponent, upward).map((pair) => ({ minor, pair })));
  return fc.record({ tax: charge, serviceCharge: charge }, { requiredKeys: [] }).map((charges) => ({
    minor: (charges.tax?.minor ?? 0) + (charges.serviceCharge?.minor ?? 0),
    // A charge that counts as 0 minor units is none, so the refusal leaves it unnamed.
    named: [charges.tax, charges.serviceCharge].some((charge) => (charge?.minor ?? 0) !== 0),
    pairs: Object.fromEntries(
      Object.entries(charges).map(([key, charge]) => [key, charge.pair]),
    ) as { readonly tax?: Pair<number>; readonly serviceCharge?: Pair<number> },
  }));
}

/** A fraction of a minor unit an amount may be written with, or none, minus zero included. */
const subMinor = fc.oneof(fc.constantFrom(0, -0), fc.double({ min: -0.4, max: 0.4, noNaN: true }));

/** How many minor units a seed's total is from its items: within one, which decodes. */
const withinOneMinorUnit = fc.constantFrom(-1, 0, 1);

/** A seed's limits, and the parts of it a test chooses. */
type SeedOptions = {
  readonly minLength: number;
  readonly maxLength: number;
  /** How many minor units the total is from the items. */
  readonly off?: fc.Arbitrary<number> | undefined;
  /**
   * Whether the items and total are whole units, which a seed in any currency counts alike, with
   * the total equal to the items' sum, and every amount within KWD's limit, the least here.
   * Otherwise they're written in the currency's minor units.
   */
  readonly whole?: boolean | undefined;
};

/**
 * A seed within the limits as it's written, and as it's stored once decoded and encoded, with its
 * currency, as the total is compared in, the sum of its items, tax and service charge and its total
 * in minor units, and whether a refusal names its tax and service charge.
 */
function seedWith({ minLength, maxLength, off = withinOneMinorUnit, whole = false }: SeedOptions) {
  return fc
    .record(
      {
        title: same(text()),
        address: same(text()),
        phone,
        website,
        purchasedAt,
        mealType: same(text(64)),
        currency,
        displayCurrency: currency,
        rate: same(fc.double({ min: Number.MIN_VALUE, max: MAX_RATE, noNaN: true })),
        rateDate,
        roster: same(fc.array(text(), { maxLength: MAX_ROSTER })),
      },
      { requiredKeys: ['title', 'roster'] },
    )
    .chain((pairs) => {
      const code = pairs.currency?.stored ?? 'USD';
      const decimals = whole ? 0 : (EXPONENTS[code] ?? 2);
      const fractions = whole ? fc.constantFrom(0, -0) : subMinor;
      // The bank charge is in the display currency when that's another, and otherwise in USD.
      const display = pairs.displayCurrency?.stored;
      const bankCode = display !== undefined && display !== code ? display : 'USD';
      // Whole units stay within KWD's limit, the least here, as a test may change the currency.
      const limit = whole ? LEAST_LIMIT : limitIn(code);
      const bankLimit = whole ? LEAST_LIMIT : limitIn(bankCode);
      return fc
        .tuple(
          items({ minLength, maxLength }, decimals, limit, fractions),
          off,
          fc.record({
            cardTipEur: tip(limit),
            cashTipEur: tip(limit),
            bankUsd: amount(bankLimit),
          }),
          addedCharges(decimals, limit, fractions),
        )
        .chain(([listed, by, charges, added]) =>
          minorAmount(listed.minor + added.minor + by, decimals, fractions).map((total) => ({
            pairs: { ...pairs, ...charges, ...added.pairs, items: listed.pair, total },
            code,
            exponent: decimals,
            linesMinor: listed.minor + added.minor,
            namesTaxOrService: added.named,
            totalMinor: listed.minor + added.minor + by,
          })),
        );
    })
    .map(({ pairs, ...counted }) => {
      const entries = Object.entries(pairs);
      // A display currency that's the receipt's own, USD when it names none, is stored as none.
      const own = pairs.displayCurrency?.stored === (pairs.currency?.stored ?? 'USD');
      return {
        ...counted,
        written: Object.fromEntries(
          entries.map(([key, pair]) => [key, pair.written]),
        ) as unknown as WrittenSeed,
        stored: Object.fromEntries(
          entries
            .filter(([key]) => !own || key !== 'displayCurrency')
            .map(([key, pair]) => [key, pair.stored]),
        ) as unknown as WrittenSeed,
      };
    });
}

/**
 * `minor` minor units of `code`, a currency with `exponent` decimals, written as an agent reads
 * them: its digits with a point before the last `exponent` of them, then the code.
 */
function moneyText(minor: number, exponent: number, code: string): string {
  const digits = String(Math.abs(minor)).padStart(exponent + 1, '0');
  const point = digits.length - exponent;
  const number = exponent === 0 ? digits : `${digits.slice(0, point)}.${digits.slice(point)}`;
  return `${minor < 0 ? '-' : ''}${number} ${code}`;
}

/** One text field of a seed, with its limit and how to put a value in it. */
type TextField = {
  readonly path: string;
  readonly max: number;
  readonly set: (seed: WrittenSeed, value: string) => WrittenSeed;
};

const textFields: readonly TextField[] = [
  ...(['title', 'address', 'website'] as const).map((key) => ({
    path: key,
    max: MAX_TEXT,
    set: (s: WrittenSeed, value: string) => ({ ...s, [key]: value }),
  })),
  ...(['phone', 'mealType'] as const).map((key) => ({
    path: key,
    max: 64,
    set: (s: WrittenSeed, value: string) => ({ ...s, [key]: value }),
  })),
  ...(['purchasedAt', 'rateDate'] as const).map((key) => ({
    path: key,
    max: 32,
    set: (s: WrittenSeed, value: string) => ({ ...s, [key]: value }),
  })),
  {
    path: 'roster[0]',
    max: MAX_TEXT,
    set: (s, value) => ({ ...s, roster: [value, ...s.roster.slice(1)] }),
  },
  ...(
    [
      ['id', 64],
      ['name', MAX_TEXT],
      ['en', MAX_TEXT],
    ] as const
  ).map(([key, max]) => ({
    path: `items[0].${key}`,
    max,
    set: (s: WrittenSeed, value: string) => ({
      ...s,
      items: s.items.map((i, index) => (index === 0 ? { ...i, [key]: value } : i)),
    }),
  })),
];

const WEBSITE = 'must be a website, such as daenzoal29.com or https://daenzoal29.com/menu';
const PHONE = 'must be a phone number, with at least one digit';
const PURCHASE_TIME =
  'must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM';
const ISO_8601_DATE = 'must be an ISO 8601 date, such as 2026-11-30';
const ISO_YEAR = 'must be an ISO date in a year from 0001 to 9999';

/** A day the calendar doesn't have: a day past its month's end, day 00, or month 00 or 13 to 19. */
const impossibleDay = fc.oneof(
  calendarDay.chain(({ year, month }) =>
    fc
      .integer({ min: daysIn(year, month) + 1, max: 39 })
      .map((day) => `${digits(year, 4)}-${digits(month)}-${digits(day)}`),
  ),
  calendarDay.map(({ year, month }) => `${digits(year, 4)}-${digits(month)}-00`),
  fc
    .tuple(calendarDay, fc.constantFrom(0, 13, 19))
    .map(([{ year, day }, month]) => `${digits(year, 4)}-${digits(month)}-${digits(day)}`),
);

/** A day written as people do, but not as ISO 8601: `24/11/2026`, `11/24/2026` or `24.11.2026`. */
const localDay = fc
  .tuple(
    calendarDay,
    fc.constantFrom(
      (dd: string, mm: string, yyyy: string) => `${dd}/${mm}/${yyyy}`,
      (dd: string, mm: string, yyyy: string) => `${mm}/${dd}/${yyyy}`,
      (dd: string, mm: string, yyyy: string) => `${dd}.${mm}.${yyyy}`,
    ),
  )
  .map(([{ year, month, day }, write]) => write(digits(day), digits(month), digits(year, 4)));

/** A note a receipt might print where a value goes. */
const note = fc.constantFrom('n/a', 'none', 'unknown', 'see back', '-');

/** A note a receipt might print where a date goes. */
const dateNote = fc.oneof(note, fc.constantFrom('Nov 24, 2026', 'yesterday'));

/**
 * Whether this `Temporal` reads dates in `calendar`. Node's reads them all; temporal-polyfill's,
 * which the `polyfill` project runs these tests with, reads `gregory` but not `hebrew` or
 * `japanese`.
 */
function knowsCalendar(calendar: string): boolean {
  try {
    Temporal.PlainDate.from(`2026-11-30[u-ca=${calendar}]`);
    return true;
  } catch {
    return false;
  }
}

/** A field with rules, and text that looks like its value but that its codec refuses. */
type LookAlike = {
  readonly field: 'website' | 'phone' | 'purchasedAt' | 'rateDate';
  readonly message: string;
  readonly value: fc.Arbitrary<Pair<string>>;
};

const lookAlikes: readonly LookAlike[] = [
  {
    field: 'website',
    message: WEBSITE,
    value: padded(
      fc.oneof(
        // An email address, whose name reads as a link's user name.
        fc
          .tuple(fc.stringMatching(/^[a-z0-9._+-]{1,20}$/), host)
          .map(([name, at]) => `${name}@${at}`),
        // A social handle, or a single word, whose host has no dot, or reads as an IP address, as
        // `12345` does.
        fc.stringMatching(/^@[a-zA-Z0-9_]{1,20}$/),
        fc.stringMatching(/^[a-zA-Z0-9]{1,20}$/),
        // A link to an IP address.
        fc
          .tuple(
            fc.constantFrom('', 'https://', 'http://'),
            ipHost,
            fc.constantFrom('', '/', '/menu'),
          )
          .map((parts) => parts.join('')),
        // A link with a user name and a password in it.
        fc
          .tuple(
            fc.constantFrom('', 'https://'),
            fc.stringMatching(/^[a-z]{1,8}:[a-z0-9]{1,8}$/),
            host,
          )
          .map(([scheme, user, at]) => `${scheme}${user}@${at}`),
        // Another scheme, whose name reads as a host without a dot.
        fc.tuple(fc.constantFrom('ftp://', 'mailto:'), host).map((parts) => parts.join('')),
        note,
      ),
      MAX_TEXT,
    ),
  },
  {
    field: 'phone',
    message: PHONE,
    value: padded(
      fc.oneof(
        // Text with no digit: letters and the marks a number is printed with.
        fc
          .tuple(
            fc.constantFrom(...LETTERS, ...PHONE_MARKS),
            fc.string({ unit: fc.constantFrom(...LETTERS, ...PHONE_MARKS, ' '), maxLength: 40 }),
          )
          .map((parts) => parts.join('')),
        note,
      ),
      64,
    ),
  },
  {
    field: 'purchasedAt',
    message: PURCHASE_TIME,
    value: padded(
      fc.oneof(
        impossibleDay,
        localDay,
        fc.tuple(localDay, minute).map(([day, time]) => `${day} ${time}`),
        // An hour or a minute the clock doesn't have.
        fc
          .tuple(isoDay, fc.integer({ min: 24, max: 99 }), fc.integer({ min: 0, max: 59 }))
          .map(([day, hour, m]) => `${day}T${digits(hour)}:${digits(m)}`),
        fc
          .tuple(isoDay, fc.integer({ min: 0, max: 23 }), fc.integer({ min: 60, max: 99 }))
          .map(([day, hour, m]) => `${day}T${digits(hour)}:${digits(m)}`),
        // ISO 8601's basic form, year 0, or a digit straight after the day or the minutes.
        isoDay.map((day) => day.replaceAll('-', '')),
        isoDay.map((day) => `0000${day.slice(4)}`),
        fc.tuple(isoDay, fc.constantFrom(...DIGITS)).map((parts) => parts.join('')),
        fc
          .tuple(isoDay, minute, fc.constantFrom(...DIGITS))
          .map(([day, time, digit]) => `${day}T${time}${digit}`),
        dateNote,
      ),
      32,
    ),
  },
  {
    field: 'rateDate',
    message: ISO_8601_DATE,
    value: padded(
      fc.oneof(
        impossibleDay,
        localDay,
        // A UTC time, which says when rather than which day, or a month without its day.
        fc.tuple(isoDay, minute).map(([day, time]) => `${day}T${time}Z`),
        isoDay.map((day) => day.slice(0, 7)),
        dateNote,
      ),
      32,
    ),
  },
  {
    // A day ISO 8601 writes, but in year 0 or past 9999.
    field: 'rateDate',
    message: ISO_YEAR,
    value: padded(
      fc.oneof(
        calendarDay.map(({ month, day }) => `0000-${digits(month)}-${digits(day)}`),
        fc
          .tuple(fc.integer({ min: 10000, max: 275759 }), calendarDay)
          .map(
            ([year, { month, day }]) =>
              `+${digits(year, 6)}-${digits(month)}-${digits(Math.min(day, daysIn(year, month)))}`,
          ),
      ),
      32,
    ),
  },
  // A day in another calendar, which a `Temporal` that doesn't know the calendar can't read at all.
  ...['hebrew', 'gregory', 'japanese'].map((calendar): LookAlike => ({
    field: 'rateDate',
    message: knowsCalendar(calendar) ? ISO_YEAR : ISO_8601_DATE,
    value: padded(
      isoDay.map((day) => `${day}[u-ca=${calendar}]`),
      32,
    ),
  })),
];

describe('receiptSeedSchema', () => {
  it('decodes every seed within the limits, and encodes it to its stored form and back', () => {
    fc.assert(
      fc.property(seedWith({ minLength: 1, maxLength: MAX_ITEMS }), ({ written, stored }) => {
        expect(receiptSeedSchema.encode(receiptSeedSchema.parse(written))).toStrictEqual(stored);
        expect(receiptSeedSchema.encode(receiptSeedSchema.parse(stored))).toStrictEqual(stored);
      }),
    );
  });

  it('reads a display currency equal to the receipt currency, each in any case, as none', () => {
    fc.assert(
      fc.property(
        // Whole units, which every currency counts alike, as the currency is chosen after them.
        seedWith({ minLength: 1, maxLength: 3, whole: true, off: fc.constant(0) }),
        ownDisplayCurrency,
        ({ written, stored }, own) => {
          const { currency: _written, ...writtenRest } = written;
          const { currency: _stored, displayCurrency: _display, ...storedRest } = stored;
          const given =
            own.currency === undefined
              ? { ...writtenRest, displayCurrency: own.displayCurrency }
              : { ...writtenRest, currency: own.currency, displayCurrency: own.displayCurrency };
          expect(receiptSeedSchema.encode(receiptSeedSchema.parse(given))).toStrictEqual(
            own.currency === undefined ? storedRest : { ...storedRest, currency: own.code },
          );
        },
      ),
    );
  });

  it("refuses a look-alike in a field with rules with that field's codec's message alone", () => {
    const withLookAlike = fc
      .tuple(seedWith({ minLength: 1, maxLength: MAX_ITEMS }), fc.constantFrom(...lookAlikes))
      .chain(([{ written }, lookAlike]) =>
        lookAlike.value.map(({ written: value }) => ({
          seed: { ...written, [lookAlike.field]: value },
          lookAlike,
        })),
      );
    fc.assert(
      fc.property(withLookAlike, ({ seed: given, lookAlike }) => {
        const issues = receiptSeedSchema.safeParse(given).error?.issues ?? [];
        expect(issues).toHaveLength(1);
        expect(formatSeedIssues(issues)).toStrictEqual([`${lookAlike.field} ${lookAlike.message}`]);
      }),
    );
  });

  it('refuses an amount or a rate past its limit, in any field, naming the field and the limit', () => {
    /** Any finite number past `max`, with each sign `signs` allows, as a seed's number field holds it. */
    function past(max: number, signs: readonly number[]) {
      return fc
        .tuple(
          fc.double({ min: max, minExcluded: true, noNaN: true, noDefaultInfinity: true }),
          fc.constantFrom(...signs),
        )
        .map(([value, sign]) => value * sign);
    }
    const withPastLimit = fc
      .tuple(seedWith({ minLength: 1, maxLength: MAX_ITEMS }), fc.nat())
      .chain(([{ written, stored, code }, at]) => {
        const index = at % written.items.length;
        const currency = currencyCodeSchema.decode(code);
        const pastAmount = past(maxAmount(currency), [1, -1]);
        const amountLimit = amountPastLimit(currency);
        // The bank charge is in the display currency when the seed keeps one, and otherwise USD.
        const bankCurrency = currencyCodeSchema.decode(stored.displayCurrency ?? 'USD');
        /** The seed with `value` in `field`, and the one problem it then has. */
        function withValue(field: string, message: string) {
          return (value: number) => ({
            seed: { ...written, [field]: value },
            expected: `${field} ${message}`,
          });
        }
        return fc.oneof(
          pastAmount.map((eur) => ({
            seed: {
              ...written,
              items: written.items.map((item, i) => (i === index ? { ...item, eur } : item)),
            },
            expected: `items[${index}].eur ${amountLimit}`,
          })),
          pastAmount.map(withValue('total', amountLimit)),
          ...['tax', 'serviceCharge', 'cardTipEur', 'cashTipEur'].map((field) =>
            past(maxAmount(currency), [1]).map(withValue(field, tipPastLimit(currency))),
          ),
          past(maxAmount(bankCurrency), [1, -1]).map(
            withValue('bankUsd', amountPastLimit(bankCurrency)),
          ),
          past(MAX_RATE, [1]).map(withValue('rate', RATE_PAST_LIMIT)),
        );
      });
    fc.assert(
      fc.property(withPastLimit, ({ seed: given, expected }) => {
        expect(problems(given)).toStrictEqual([expected]);
      }),
    );
  });

  it('refuses a negative tip in either field, past the limit too, saying a tip cannot be negative', () => {
    const withNegativeTip = fc
      .tuple(
        seedWith({ minLength: 1, maxLength: MAX_ITEMS }),
        fc.constantFrom('cardTipEur', 'cashTipEur'),
        fc.double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true }),
      )
      .map(([{ written }, field, value]) => ({ seed: { ...written, [field]: value }, field }));
    fc.assert(
      fc.property(withNegativeTip, ({ seed: given, field }) => {
        expect(problems(given)).toStrictEqual([`${field} ${TIP_NEGATIVE}`]);
      }),
    );
  });

  it('refuses a negative tax or service charge, past the limit too, saying to enter a refund as an item', () => {
    const withNegativeCharge = fc
      .tuple(
        seedWith({ minLength: 1, maxLength: MAX_ITEMS }),
        fc.constantFrom('tax', 'serviceCharge'),
        fc.double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true }),
      )
      .map(([{ written }, field, value]) => ({ seed: { ...written, [field]: value }, field }));
    fc.assert(
      fc.property(withNegativeCharge, ({ seed: given, field }) => {
        // The negative charge may also take the sum off the total, which is refused too.
        expect(problems(given)[0]).toBe(`${field} ${CHARGE_NEGATIVE}`);
      }),
    );
  });

  it('decodes only tips, tax and service charges of 0 or more, whatever finite number each holds', () => {
    // Within KWD's limit, the least here, often, so many seeds decode, and any finite number too.
    const anyAmount = fc.oneof(
      fc.double({ min: -LEAST_LIMIT, max: LEAST_LIMIT, noNaN: true }),
      fc.double({ noNaN: true, noDefaultInfinity: true }),
    );
    const withAnyAmounts = fc
      .tuple(
        seedWith({ minLength: 1, maxLength: MAX_ITEMS }),
        fc.tuple(anyAmount, anyAmount, anyAmount, anyAmount),
      )
      .map(([{ written }, [cardTipEur, cashTipEur, tax, serviceCharge]]) => ({
        ...written,
        cardTipEur,
        cashTipEur,
        tax,
        serviceCharge,
        // The total moves with the tax and service charge, so a seed with both of 0 or more
        // decodes.
        total:
          written.total + tax + serviceCharge - (written.tax ?? 0) - (written.serviceCharge ?? 0),
      }));
    fc.assert(
      fc.property(withAnyAmounts, (given) => {
        const decoded = receiptSeedSchema.safeDecode(given);
        if (decoded.success) {
          expect(decoded.data.cardTipEur).toBeGreaterThanOrEqual(0);
          expect(decoded.data.cashTipEur).toBeGreaterThanOrEqual(0);
          expect(decoded.data.tax).toBeGreaterThanOrEqual(0);
          expect(decoded.data.serviceCharge).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it('rejects each text field one unit over its limit, naming the field', () => {
    const overLimit = fc
      .tuple(seedWith({ minLength: 1, maxLength: MAX_ITEMS }), fc.constantFrom(...textFields))
      .chain(([{ written }, field]) =>
        fc
          .string({ minLength: field.max + 1, maxLength: field.max + 1 })
          .map((value) => ({ seed: field.set(written, value), field })),
      );
    fc.assert(
      fc.property(overLimit, ({ seed: given, field }) => {
        expect(problems(given)).toContain(`${field.path} must be at most ${field.max} characters`);
      }),
    );
  });

  it('names the later of two items that share an id, wherever they are', () => {
    const withDuplicate = seedWith({ minLength: 1, maxLength: MAX_ITEMS - 1 })
      .map(({ written }) => written)
      .filter((s) => s.items.some(({ id }) => id !== ''))
      .chain((s) =>
        fc
          // An empty id copied elsewhere reads as a different id, so copy only a written one.
          .constantFrom(
            ...s.items.map(({ id }, original) => ({ id, original })).filter(({ id }) => id !== ''),
          )
          .chain(({ id, original }) =>
            fc.record({
              seed: fc.constant(s),
              id: fc.constant(id),
              copyAt: fc.integer({ min: original + 1, max: s.items.length }),
              copy: item.map((i) => ({ ...i, eur: i.eur.written })),
            }),
          ),
      );
    fc.assert(
      fc.property(withDuplicate, ({ seed: given, id, copyAt, copy }) => {
        const withCopy = [
          ...given.items.slice(0, copyAt),
          { ...copy, id },
          ...given.items.slice(copyAt),
        ];
        expect(problems({ ...given, items: withCopy }).join('; ')).toContain(
          `items[${copyAt}].id "${id}" is duplicated`,
        );
      }),
    );
  });

  it('refuses a seed whose items, tax and service charge miss its total by two minor units or more, saying by how much', () => {
    const off = fc
      // Up to 1e12 minor units: with items up to half the limit, 10^13 minor units, the total
      // stays within it.
      .tuple(fc.integer({ min: 2, max: 1e12 }), fc.boolean())
      .map(([gap, over]) => (over ? gap : -gap));
    fc.assert(
      fc.property(
        seedWith({ minLength: 1, maxLength: MAX_ITEMS, off }),
        ({ written, code, exponent, linesMinor, namesTaxOrService, totalMinor }) => {
          const difference = totalMinor - linesMinor;
          const short = difference > 0;
          const gap = `${moneyText(Math.abs(difference), exponent, code)} ${short ? 'less' : 'more'}`;
          const advice = short
            ? 'find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item'
            : `remove a subtotal, VAT already in the prices or a line counted twice${namesTaxOrService ? ', or set tax to 0 if it is that VAT' : ''}, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line`;
          expect(problems(written)).toStrictEqual([
            `total is ${moneyText(totalMinor, exponent, code)}, but ${namesTaxOrService ? 'the items, tax and service charge' : 'the items'} add up to ${moneyText(linesMinor, exponent, code)}, ${gap}; ${advice}`,
          ]);
        },
      ),
    );
  });
});
