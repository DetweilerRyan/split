import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { amountOrZero, maxAmount } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import iso4217 from '@/domain/money/iso4217.json' with { type: 'json' };

import {
  MAX_ITEM_ID,
  createItemId,
  parseItemId,
  createParticipantId,
  nameKey,
  parseParticipantId,
  roomMetaSchema,
} from './roomSnapshot';

/**
 * How one character of a word is written: as it is, upper-cased, with its accent as a separate
 * combining mark, fullwidth, or as the Kelvin sign, which is a `k` once normalized.
 */
type Writing = 'plain' | 'upper' | 'decomposed' | 'fullwidth' | 'lookalike';

function write(c: string, how: Writing): string {
  switch (how) {
    case 'plain':
      return c;
    case 'upper':
      // `ß` upper-cases to `SS`, which lower-cases to `ss`, a different word.
      return c.toUpperCase().toLowerCase() === c ? c.toUpperCase() : c;
    case 'decomposed':
      return c.normalize('NFD');
    case 'fullwidth':
      return /^[a-z0-9]$/.test(c) ? String.fromCodePoint(c.codePointAt(0)! + 0xfee0) : c;
    case 'lookalike':
      return c === 'k' ? 'K' : c;
    default: {
      const unhandled: never = how;
      return unhandled;
    }
  }
}

/**
 * Characters a name's key keeps, each as its key writes it: Latin letters and digits, accented Latin
 * letters, and letters and digits of other scripts, including an Arabic-Indic digit.
 */
const kept = [...'abcdefghijklmnopqrstuvwxyz0123456789kéëøßñ李王мжبع٣'];

/** A word of `letters`, from the characters a key keeps, written in any of those ways. */
function wordOf(letters: fc.Arbitrary<readonly string[]>) {
  return fc
    .tuple(
      letters,
      fc.array(fc.constantFrom<Writing>('plain', 'upper', 'decomposed', 'fullwidth', 'lookalike')),
    )
    .map(([chars, how]) => ({
      id: chars.join(''),
      written: chars.map((c, i) => write(c, how[i] ?? 'plain')).join(''),
    }));
}

/** A word of the characters a key keeps, written in any of those ways. */
const word = wordOf(fc.array(fc.constantFrom(...kept), { minLength: 1 }));

/**
 * Characters with no letter or digit in them: spacing, punctuation, hyphens, symbols and emoji.
 * None is a combining mark, which would join the word before it.
 */
const symbols = [' ', '\t', ' ', '-', '_', '.', ',', "'", '&', '/', '(', ')', '!', '€', '·'];
const separator = fc.string({
  unit: fc.constantFrom(...symbols, '\u{1F389}', '❤️'),
  minLength: 1,
});

/** A name as a person might type it, starting with a `first` word, with the key it should give. */
function nameOf(first: typeof word) {
  return fc
    .record({
      first,
      rest: fc.array(word, { maxLength: 3 }),
      between: fc.array(separator, { minLength: 3, maxLength: 3 }),
      before: fc.option(separator, { nil: '' }),
      after: fc.option(separator, { nil: '' }),
    })
    .map(
      ({ first: head, rest, between, before, after }) =>
        [[head, ...rest], between, before, after] as const,
    )
    .map(([words, between, before, after]) => ({
      written:
        before +
        words.map((w) => w.written).reduce((acc, w, i) => acc + between[(i - 1) % 3] + w) +
        after,
      id: words.map((w) => w.id).join('-'),
    }));
}

/** A name as a person might type it, with the key it should give. */
const name = nameOf(word);

/** A name with no letter or digit, including combining marks with nothing to attach to. */
const nameless = fc.string({
  unit: fc.constantFrom(...symbols, '\u{1F389}', '́', '̈'),
});

describe('nameKey', () => {
  it('gives every way of writing a name the same key: its words, lower-cased, joined by hyphens', () => {
    fc.assert(
      fc.property(name, ({ written, id }) => {
        expect(nameKey(written)).toBe(id);
      }),
    );
  });

  it('gives no key for a name with no letter or digit', () => {
    fc.assert(
      fc.property(nameless, (written) => {
        expect(nameKey(written)).toBeNull();
      }),
    );
  });

  it('gives a key for any text with a letter or digit in it, so it names someone', () => {
    fc.assert(
      fc.property(someone, (written) => {
        expect(nameKey(written)).not.toBeNull();
      }),
    );
  });
});

/**
 * Any text, with a letter or digit an id keeps somewhere in it, so it names someone. The letter
 * may carry a combining mark that stays one after normalizing, such as a Devanagari vowel sign.
 */
const someone = fc
  .tuple(
    fc.string({ unit: 'binary' }),
    fc.constantFrom(...kept),
    fc.constantFrom('', '\u093f', '\u094d', '\u0301'),
    fc.string({ unit: 'binary' }),
  )
  .map(([before, letter, mark, after]) => before + letter + mark + after);

/** One UTF-16 code unit, which is what an item id's 64-character limit counts. */
const codeUnit = fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code));

/** Strings that look like a person id but aren't one. */
const notAnId = fc.oneof(
  fc.uuid({ version: 4 }).map((uuid) => `urn:split:user:session:${uuid}`),
  fc.uuid({ version: 4 }).map((uuid) => `urn:split:person:${uuid}x`),
  fc.uuid({ version: 4 }).map((uuid) => ` urn:split:person:${uuid}`),
  fc.uuid({ version: 4 }),
  fc.uuid({ version: 1 }).map((uuid) => `urn:split:person:${uuid}`),
  name.map(({ id }) => `p-${id}`),
  fc.string(),
);

describe('parseParticipantId', () => {
  it('accepts every id createParticipantId makes, as it is', () => {
    fc.assert(
      fc.property(fc.uuid({ version: 4 }), (uuid) => {
        const id = createParticipantId(() => uuid);
        expect(id).toBe(`urn:split:person:${uuid}`);
        expect(parseParticipantId(id)).toBe(id);
      }),
    );
  });

  it("refuses a string that isn't urn:split:person: and a version 4 UUID", () => {
    fc.assert(
      fc.property(notAnId, (value) => {
        expect(parseParticipantId(value)).toBeNull();
      }),
    );
  });
});

describe('parseItemId', () => {
  it('accepts every id the app mints, and any other text up to 64 characters, as it is', () => {
    const minted = fc
      .tuple(
        fc.nat(),
        fc.string({
          unit: fc.constantFrom(...'0123456789abcdefghijklmnopqrstuvwxyz'),
          minLength: 1,
          maxLength: 5,
        }),
      )
      .map(([time, random]) => `item-${time}-${random}`);
    const preset = fc.nat({ max: 199 }).map((index) => `item-${index}`);
    const anyText = fc.string({ unit: codeUnit, minLength: 1, maxLength: MAX_ITEM_ID });
    fc.assert(
      fc.property(fc.oneof(minted, preset, anyText), (id) => {
        expect(parseItemId(id)).toBe(id);
      }),
    );
  });

  it('refuses an empty id, and one longer than 64 characters', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(''), fc.string({ minLength: MAX_ITEM_ID + 1, maxLength: 200 })),
        (id) => {
          expect(parseItemId(id)).toBeNull();
        },
      ),
    );
  });
});

describe('createItemId', () => {
  /** A time in epoch milliseconds, as the shell's clock gives one, from 1970 to far past today. */
  const time = fc.nat({ max: Number.MAX_SAFE_INTEGER });
  /** A random number as `Math.random()` gives one: from 0 up to, but not including, 1. */
  const random = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

  it('makes an item id from the time and up to five base-36 digits, which parses as it is', () => {
    fc.assert(
      fc.property(time, random, (now, r) => {
        const id = createItemId(now, r);
        expect(id).toMatch(new RegExp(`^item-${now}-[0-9a-z]{0,5}$`));
        expect(parseItemId(id)).toBe(id);
      }),
    );
  });

  it('gives items made in different milliseconds different ids, whatever their random numbers', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(time, { minLength: 2, maxLength: 2 }),
        random,
        random,
        ([a, b], ra, rb) => {
          expect(createItemId(a!, ra)).not.toBe(createItemId(b!, rb));
        },
      ),
    );
  });
});

/** Every current and historic ISO 4217 code, which the room reads, in every runtime. */
const KNOWN = new Set(iso4217.known);

/**
 * Three ASCII letters as a device might store them for a currency: a known code in upper or lower
 * case, such as `EUR` or `dem`, or any three letters, mostly no ISO 4217 code, such as `XYZ`.
 */
const storedCode = fc.oneof(
  fc
    .tuple(fc.constantFrom(...iso4217.known), fc.boolean())
    .map(([code, lower]) => (lower ? code.toLowerCase() : code)),
  fc.string({
    unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    minLength: 3,
    maxLength: 3,
  }),
);

describe("a room's currencies", () => {
  it('reads a known code as itself, and any other as USD and as no display currency', () => {
    fc.assert(
      fc.property(storedCode, (written) => {
        const code = written.toUpperCase();
        const known = KNOWN.has(code);
        expect(
          roomMetaSchema.parse({ currency: written, exchange: { currency: written } }),
        ).toMatchObject({ currency: known ? code : 'USD', displayCurrency: known ? code : null });
      }),
    );
  });

  it('reads anything a device stores as a known currency', () => {
    fc.assert(
      fc.property(fc.oneof(storedCode, fc.jsonValue()), (currency) => {
        expect(KNOWN.has(roomMetaSchema.parse({ currency }).currency)).toBe(true);
      }),
    );
  });
});

/** Any currency a room may hold, decoded. */
const anyCurrency = fc
  .constantFrom(...iso4217.known)
  .map((code) => currencyCodeSchema.decode(code));

/** Which of the room's tips a value is stored in. */
const tipField = fc.constantFrom('cardTipEur', 'cashTipEur');

/** A number as a device may store it: itself, or its text. */
function storedTip(number: number) {
  return fc.constantFrom(number, String(number));
}

describe("a room's tips", () => {
  it('reads any tip from 0 to its limit, stored as a number or text, as itself', () => {
    const tip = anyCurrency.chain((code) =>
      fc
        .oneof(
          fc.constantFrom(0, -0, maxAmount(code)),
          fc.double({ min: 0, max: maxAmount(code), noNaN: true }),
        )
        .chain((number) => storedTip(number).map((value) => ({ code, number, value }))),
    );
    fc.assert(
      fc.property(tip, tipField, ({ code, number, value }, field) => {
        const read = roomMetaSchema.parse({ currency: code, [field]: value })[field];
        expect(read).toStrictEqual({ kind: 'valid', value: number === 0 ? 0 : number });
      }),
    );
  });

  it('reads any negative tip, stored as a number or text, past the limit too, as unreadable, counted as 0', () => {
    const negative = anyCurrency.chain((code) =>
      fc
        .double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true })
        .chain((number) => storedTip(number).map((value) => ({ code, value }))),
    );
    fc.assert(
      fc.property(negative, tipField, ({ code, value }, field) => {
        const read = roomMetaSchema.parse({ currency: code, [field]: value })[field];
        expect(read).toStrictEqual({ kind: 'invalid', raw: String(value) });
        expect(amountOrZero(read)).toBe(0);
      }),
      {
        examples: [
          // Found by a local run on #303.
          [{ code: currencyCodeSchema.decode('CLF'), value: -0.0001 }, 'cashTipEur'],
        ],
      },
    );
  });
});
