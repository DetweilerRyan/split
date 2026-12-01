import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  MAX_ITEMS,
  MAX_ROSTER,
  MAX_TEXT,
  formatSeedIssues,
  receiptSeedSchema,
} from './receiptSeed';

/** A seed as it's given, before decoding: its stored form is one of these too. */
type WrittenSeed = z.input<typeof receiptSeedSchema>;

/** A value as an agent may write it, and as the seed stores it once decoded and encoded. */
type Pair<T> = { readonly written: T; readonly stored: T };

/** What the schema says is wrong with `value`, as `formatSeedIssues` writes it: none when it decodes. */
function problems(value: unknown): readonly string[] {
  const result = receiptSeedSchema.safeParse(value);
  return result.success ? [] : formatSeedIssues(result.error.issues);
}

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

/** White space a value may be written with around it, which it's stored without. */
const padding = fc.string({ unit: fc.constantFrom(' ', '\t', '\n'), maxLength: 3 });

/** `arbitrary`'s text, written with white space around it. */
function padded(arbitrary: fc.Arbitrary<string>): fc.Arbitrary<Pair<string>> {
  return fc
    .tuple(padding, arbitrary, padding)
    .map(([before, value, after]) => ({ written: `${before}${value}${after}`, stored: value }));
}

/** Blank text, which means not printed, and is stored as `''`. */
const blank = padding.map((written) => ({ written, stored: '' }));

/** A finite amount, stored without the sign of minus zero. */
const amount = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .map((value) => ({ written: value, stored: value === 0 ? 0 : value }));

/** Currency codes the schema accepts, in the cases a receipt or an agent might write them. */
const currency = fc.constantFrom(
  { written: 'USD', stored: 'USD' },
  { written: 'EUR', stored: 'EUR' },
  { written: 'jpy', stored: 'JPY' },
  { written: 'Chf', stored: 'CHF' },
  { written: 'kwd', stored: 'KWD' },
);

/** A day as ISO 8601 writes it, in a year from 0001 to 9999. */
const isoDay = fc
  .record({
    year: fc.integer({ min: 1, max: 9999 }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 28 }),
  })
  .map(
    ({ year, month, day }) =>
      `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  );

/** A time to the minute, `HH:MM`. */
const minute = fc
  .record({ hour: fc.integer({ min: 0, max: 23 }), minute: fc.integer({ min: 0, max: 59 }) })
  .map(({ hour, minute: m }) => `${String(hour).padStart(2, '0')}:${String(m).padStart(2, '0')}`);

/**
 * A purchase time: a day, or a day and a time with a `T` or a space between them, and seconds,
 * which it's stored without.
 */
const purchasedAt = fc.oneof(
  blank,
  padded(isoDay),
  fc
    .record({
      before: padding,
      day: isoDay,
      separator: fc.constantFrom('T', ' '),
      time: minute,
      seconds: fc.constantFrom('', ':00', ':59'),
    })
    .map(({ before, day, separator, time, seconds }) => ({
      written: `${before}${day}${separator}${time}${seconds}`,
      stored: `${day}T${time}`,
    })),
);

/** A website: a bare domain, or a link with a path. */
const website = fc.oneof(
  blank,
  padded(
    fc
      .tuple(
        fc.constantFrom('', 'https://', 'http://'),
        fc.stringMatching(/^[a-z0-9]{1,30}$/),
        fc.constantFrom('.com', '.hr', '.it', '.co.uk'),
        fc.stringMatching(/^(\/[a-z0-9]{0,20})?$/),
      )
      .map((parts) => parts.join('')),
  ),
);

/** A phone number as printed: digits, with spaces, brackets and dashes between them. */
const phone = fc.oneof(blank, padded(fc.stringMatching(/^\+?\d([\d ()-]{0,40}\d)?$/)));

// No written id starts `item-`, which an empty id is stored as followed by its position, so ids
// that differ as written differ as stored too. The capital keeps the id's length.
const itemId = text(64).map((id) => (id.startsWith('item-') ? `I${id.slice(1)}` : id));

const item = fc.record({ id: itemId, name: text(), en: text(), eur: amount });

/** Items whose ids, as they're stored, are all different: an empty one is stored by its place. */
function items(count: { readonly minLength: number; readonly maxLength: number }) {
  return fc.uniqueArray(item, { selector: (i) => i.id, ...count }).map((list) => ({
    written: list.map((i) => ({ ...i, eur: i.eur.written })),
    stored: list.map((i, index) => ({
      ...i,
      id: i.id !== '' ? i.id : `item-${index}`,
      eur: i.eur.stored,
    })),
  }));
}

/** A seed within the limits as it's written, and as it's stored once decoded and encoded. */
function seedWith(itemCount: { readonly minLength: number; readonly maxLength: number }) {
  return fc
    .record(
      {
        title: same(text()),
        address: same(text()),
        phone,
        website,
        purchasedAt,
        mealType: same(text(64)),
        cardTipEur: amount,
        cashTipEur: amount,
        bankUsd: amount,
        currency,
        displayCurrency: currency,
        rate: same(fc.double({ min: Number.MIN_VALUE, max: 1e9, noNaN: true })),
        rateDate: fc.oneof(blank, padded(isoDay)),
        roster: same(fc.array(text(), { maxLength: MAX_ROSTER })),
        items: items(itemCount),
      },
      { requiredKeys: ['title', 'cardTipEur', 'cashTipEur', 'bankUsd', 'roster', 'items'] },
    )
    .map((pairs) => {
      const entries = Object.entries(pairs);
      return {
        written: Object.fromEntries(
          entries.map(([key, pair]) => [key, pair.written]),
        ) as unknown as WrittenSeed,
        stored: Object.fromEntries(
          entries.map(([key, pair]) => [key, pair.stored]),
        ) as unknown as WrittenSeed,
      };
    });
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

describe('receiptSeedSchema', () => {
  it('decodes every seed within the limits, and encodes it to its stored form and back', () => {
    fc.assert(
      fc.property(seedWith({ minLength: 0, maxLength: MAX_ITEMS }), ({ written, stored }) => {
        expect(receiptSeedSchema.encode(receiptSeedSchema.parse(written))).toStrictEqual(stored);
        expect(receiptSeedSchema.encode(receiptSeedSchema.parse(stored))).toStrictEqual(stored);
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
});
