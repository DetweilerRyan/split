import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import { type CurrencyCode, currencyCodeSchema, toMinor } from './currency';
import {
  MAX_MINOR,
  MAX_RATE,
  MIN_TIP,
  RATE_PAST_LIMIT,
  TIP_NEGATIVE,
  amountFromField,
  amountOrZero,
  amountPastLimit,
  amountSchema,
  encodeAmount,
  fieldText,
  formatRate,
  maxAmount,
  rateFromField,
  rateSchema,
  tipFromField,
  tipPastLimit,
  tipRefusal,
  tipSchema,
} from './amount';

const eur = currencyCodeSchema.decode('EUR');
const inEur = amountSchema(eur);

describe('amountSchema', () => {
  it.each([
    [12.5, 12.5],
    [-3, -3],
    [0, 0],
    ['12.5', 12.5],
    [' 7 ', 7],
    ['-0.25', -0.25],
  ])('decodes %j as the amount %j', (written, amount) => {
    expect(inEur.decode(written)).toBe(amount);
  });

  it.each([-0, '-0'])('decodes minus zero, %j, as 0', (written) => {
    expect(Object.is(inEur.decode(written), 0)).toBe(true);
  });

  it.each(['', '   ', 'abc', '1,5', '12 EUR', 'Infinity', Infinity, -Infinity, Number.NaN])(
    'refuses %j, which holds no finite number',
    (written) => {
      expect(inEur.safeDecode(written).success).toBe(false);
    },
  );

  it('encodes an amount as the number it is', () => {
    // Built here, not at the top of the file, so a change to the schema's encoding shows.
    const schema = amountSchema(eur);
    expect(schema.encode(schema.decode('19.99'))).toBe(19.99);
    expect(encodeAmount(inEur.decode('19.99'))).toBe(19.99);
  });

  it('keeps an amount typed in a form that does not decode as it was typed', () => {
    const field = parsedFieldGenericSchema(inEur);
    expect(field.parse('12,50')).toStrictEqual({ kind: 'invalid', raw: '12,50' });
    expect(field.parse('12.50')).toStrictEqual({ kind: 'valid', value: 12.5 });
    expect(field.parse('')).toStrictEqual({ kind: 'empty' });
  });
});

describe('amountOrZero', () => {
  const field = parsedFieldGenericSchema(inEur);

  it('counts an amount that decoded as its value', () => {
    expect(amountOrZero(field.parse('12.5'))).toBe(12.5);
  });

  it('counts no amount as 0', () => {
    expect(amountOrZero(field.parse(''))).toBe(0);
  });

  it("counts an amount that didn't decode as 0", () => {
    expect(amountOrZero(field.parse('12,50'))).toBe(0);
  });
});

describe('rateSchema', () => {
  it.each([
    [1.08, 1.08],
    ['0.0062', 0.0062],
    [' 150 ', 150],
  ])('decodes %j as the rate %j', (written, rate) => {
    expect(rateSchema.decode(written)).toBe(rate);
  });

  it.each([0, -0, '0', -1.08, '-1', '', 'abc', Infinity, Number.NaN])(
    'refuses %j, which is no rate above 0',
    (written) => {
      expect(rateSchema.safeDecode(written).success).toBe(false);
    },
  );

  it('encodes a rate as the number it is', () => {
    expect(rateSchema.encode(rateSchema.decode('1.08'))).toBe(1.08);
  });

  it('keeps a rate that does not decode as it was written', () => {
    expect(parsedFieldGenericSchema(rateSchema).parse('-1')).toStrictEqual({
      kind: 'invalid',
      raw: '-1',
    });
  });
});

describe('amountFromField', () => {
  it.each([
    ['12.5', 12.5],
    ['12,50', 12.5],
    [',5', 0.5],
    [' 7 ', 7],
    ['-3', -3],
    ['0', 0],
  ])('reads %j as the amount %j', (text, amount) => {
    expect(amountFromField(text, eur)).toStrictEqual({ kind: 'valid', value: amount });
  });

  it.each(['', '   '])('reads %j, a blank field, as no amount', (text) => {
    expect(amountFromField(text, eur)).toStrictEqual({ kind: 'empty' });
  });

  it.each(['abc', '1.234,56', '1,234.56', '1e3', '12 EUR', '1.2.3'])(
    'keeps %j, which is no number as a person types one, as it was typed',
    (text) => {
      expect(amountFromField(text, eur)).toStrictEqual({ kind: 'invalid', raw: text });
    },
  );
});

describe('rateFromField', () => {
  it.each([
    ['1.08', 1.08],
    ['1,08', 1.08],
    [',5', 0.5],
  ])('reads %j as the rate %j', (text, rate) => {
    expect(rateFromField(text)).toStrictEqual({ kind: 'valid', value: rate });
  });

  it.each(['', '   ', '0', '0,00'])('reads %j as no rate', (text) => {
    expect(rateFromField(text)).toStrictEqual({ kind: 'empty' });
  });

  it.each(['-1.08', 'abc', '1e3', '1.234,56'])(
    'keeps %j, which is no rate above 0, as it was typed',
    (text) => {
      expect(rateFromField(text)).toStrictEqual({ kind: 'invalid', raw: text });
    },
  );
});

describe('fieldText', () => {
  it.each([
    ['English', 'en-US', 12.5, 2, '12.50'],
    ['German, with a decimal comma', 'de-DE', 12.5, 2, '12,50'],
    ['German, without grouping', 'de-DE', 1234567.5, 2, '1234567,50'],
    ['Swiss German, with a decimal point', 'de-CH', 12.5, 2, '12.50'],
    ['Egyptian Arabic, in Latin digits', 'ar-EG', 12.5, 2, '12.50'],
    ['Hindi, in Latin digits', 'hi', 12.5, 2, '12.50'],
  ])('writes an amount in %s', (_case, locale, value, digits, text) => {
    expect(fieldText(value, digits, locale)).toBe(text);
  });

  it.each([
    ['Swedish, whose minus sign is U+2212', 'sv', '-12,50'],
    ['Finnish, whose minus sign is U+2212', 'fi', '-12,50'],
    ['Hebrew, which marks the text left to right', 'he', '-12.50'],
    ['Persian, which does both', 'fa', '-12.50'],
  ])('writes a negative amount with a hyphen in %s', (_case, locale, text) => {
    expect(fieldText(-12.5, 2, locale)).toBe(text);
  });

  it.each([
    ['pads to the decimals asked for', 3, 2, '3.00'],
    ['writes none when none are asked for', 1250, 0, '1250'],
    ['keeps every decimal past them, unrounded', 12.345, 2, '12.345'],
    ['writes a rate as stored', 1.0834, 0, '1.0834'],
    ['writes a small number out in full', 0.0000001, 0, '0.0000001'],
  ])('%s', (_case, value, digits, text) => {
    expect(fieldText(value, digits, 'en-US')).toBe(text);
  });

  it('writes out the smallest number above 0 in full', () => {
    expect(fieldText(Number.MIN_VALUE, 2, 'en-US')).toBe(`0.${'0'.repeat(323)}5`);
  });

  it('writes out a large number in full', () => {
    expect(fieldText(1.5e21, 2, 'en-US')).toBe('1500000000000000000000.00');
  });

  it("writes in the viewer's locale when given none", () => {
    expect(fieldText(12.5, 2)).toBe(
      new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, useGrouping: false }).format(
        12.5,
      ),
    );
  });
});

describe('formatRate', () => {
  it.each([
    ['en-US', 1.08, '1.0800'],
    ['de-DE', 1.08, '1,0800'],
    ['en-US', 0.123456, '0.1235'],
    ['en-US', 1234.5, '1,234.5000'],
    ['de-DE', 1234.5, '1.234,5000'],
  ])('writes a rate in %s to 4 decimals', (locale, rate, text) => {
    expect(formatRate(rate, locale)).toBe(text);
  });

  it("writes in the viewer's locale when given none", () => {
    expect(formatRate(1.08)).toBe(
      formatRate(1.08, new Intl.NumberFormat().resolvedOptions().locale),
    );
  });
});

/** The messages of a refusal's `issues`, or none when there's no refusal. */
function messages(issues: readonly z.core.$ZodIssue[] | undefined) {
  return issues?.map((issue) => issue.message) ?? [];
}

/** One currency for each number of decimals iso4217.json gives, with its limit and its digits. */
const currencies = [
  { code: 'JPY', decimals: 0, limit: 10_000_000_000_000, digits: '10000000000000' },
  { code: 'EUR', decimals: 2, limit: 100_000_000_000, digits: '100000000000' },
  { code: 'KWD', decimals: 3, limit: 10_000_000_000, digits: '10000000000' },
  { code: 'CLF', decimals: 4, limit: 1_000_000_000, digits: '1000000000' },
] as const;

/** `code`, decoded. */
function currency(code: string): CurrencyCode {
  return currencyCodeSchema.decode(code);
}

describe('the amount limit', () => {
  it('is 10^13 minor units', () => {
    expect(MAX_MINOR).toBe(10_000_000_000_000);
  });

  it.each(currencies)(
    'is $digits $code, which is 10^13 minor units, a safe integer, either way',
    ({ code, limit }) => {
      const schema = amountSchema(currency(code));
      expect(maxAmount(currency(code))).toBe(limit);
      const most = schema.decode(limit);
      const least = schema.decode(-limit);
      expect([most, least]).toStrictEqual([limit, -limit]);
      expect(toMinor(most, currency(code))).toBe(MAX_MINOR);
      expect(toMinor(least, currency(code))).toBe(-MAX_MINOR);
      expect(Number.isSafeInteger(toMinor(most, currency(code)))).toBe(true);
    },
  );

  it.each(currencies)(
    'refuses an amount one minor unit of $code past it, either way, naming it in $code',
    ({ code, decimals, limit, digits }) => {
      const message = `must be from -${digits} to ${digits} ${code}, the largest amount SplitSmart splits in ${code}; check where the amount's decimal point is`;
      const past = limit + 10 ** -decimals;
      const schema = amountSchema(currency(code));
      expect(amountPastLimit(currency(code))).toBe(message);
      expect(messages(schema.safeDecode(past).error?.issues)).toStrictEqual([message]);
      expect(messages(schema.safeDecode(-past).error?.issues)).toStrictEqual([message]);
      expect(messages(schema.safeDecode(String(past)).error?.issues)).toStrictEqual([message]);
    },
  );

  it('keeps a stored amount past it as written, which totals count as 0', () => {
    const field = parsedFieldGenericSchema(inEur);
    expect(field.parse(100_000_000_000.01)).toStrictEqual({
      kind: 'invalid',
      raw: '100000000000.01',
    });
    expect(amountOrZero(field.parse(100_000_000_000.01))).toBe(0);
    expect(field.parse(1e308)).toStrictEqual({ kind: 'invalid', raw: '1e+308' });
  });

  it("keeps an amount within one currency's limit but past another's as written there", () => {
    const jpy = parsedFieldGenericSchema(amountSchema(currency('JPY')));
    const kwd = parsedFieldGenericSchema(amountSchema(currency('KWD')));
    expect(jpy.parse(20_000_000_000)).toStrictEqual({ kind: 'valid', value: 20_000_000_000 });
    expect(kwd.parse(20_000_000_000)).toStrictEqual({ kind: 'invalid', raw: '20000000000' });
  });

  it.each([
    ['JPY', '10000000000000', 10_000_000_000_000],
    ['JPY', '-10000000000000', -10_000_000_000_000],
    ['EUR', '100000000000,00', 100_000_000_000],
    ['KWD', '-10000000000.000', -10_000_000_000],
    ['CLF', '1000000000', 1_000_000_000],
  ])('reads %j %j, typed at it, as the amount %j', (code, text, amount) => {
    expect(amountFromField(text, currency(code))).toStrictEqual({ kind: 'valid', value: amount });
  });

  it.each([
    ['JPY', '10000000000001', 10_000_000_000_000],
    ['EUR', '100000000000,01', 100_000_000_000],
    ['KWD', '-10000000000.001', 10_000_000_000],
    ['CLF', '1000000000.0001', 1_000_000_000],
    ['EUR', ` ${'9'.repeat(400)} `, 100_000_000_000],
  ])(
    'reads %j %j, a number typed past it, as past the limit %j, keeping the text',
    (code, text, limit) => {
      expect(amountFromField(text, currency(code))).toStrictEqual({
        kind: 'pastLimit',
        raw: text,
        limit,
      });
    },
  );
});

describe('tips', () => {
  const negative =
    "must be at least 0, since a tip can't be negative; enter money taken off the bill, such as a discount, as an item with a negative eur";

  it('start at 0', () => {
    expect(MIN_TIP).toBe(0);
  });

  it('refuse a negative tip with a message naming the rule', () => {
    expect(TIP_NEGATIVE).toBe(negative);
  });

  it.each([0, -0, '0', '-0', ' 0.00 '])('decode a tip of %j as 0', (written) => {
    expect(Object.is(tipSchema(eur).decode(written), 0)).toBe(true);
  });

  it.each(currencies)(
    'decode a tip of $digits $code, at the limit, and refuse one a minor unit past it, naming the limit from 0',
    ({ code, decimals, limit, digits }) => {
      const message = `must be from 0 to ${digits} ${code}, the largest amount SplitSmart splits in ${code}; check where the amount's decimal point is`;
      const schema = tipSchema(currency(code));
      expect(schema.decode(limit)).toBe(limit);
      expect(tipRefusal(limit, currency(code))).toBeNull();
      expect(tipPastLimit(currency(code))).toBe(message);
      const past = limit + 10 ** -decimals;
      expect(tipRefusal(past, currency(code))).toBe('pastLimit');
      expect(messages(schema.safeDecode(past).error?.issues)).toStrictEqual([message]);
      expect(messages(schema.safeDecode(String(past)).error?.issues)).toStrictEqual([message]);
    },
  );

  it.each(currencies)(
    'refuse a tip of minus one minor unit of $code, stored or typed, as negative',
    ({ code, decimals }) => {
      const least = -(10 ** -decimals);
      const schema = tipSchema(currency(code));
      expect(tipRefusal(least, currency(code))).toBe('negative');
      expect(messages(schema.safeDecode(least).error?.issues)).toStrictEqual([negative]);
      expect(messages(schema.safeDecode(String(least)).error?.issues)).toStrictEqual([negative]);
    },
  );

  it.each(currencies)(
    'refuse a tip of $code both negative and past the limit with the negative message alone',
    ({ code, limit, decimals }) => {
      const past = -(limit + 10 ** -decimals);
      expect(tipRefusal(past, currency(code))).toBe('negative');
      expect(messages(tipSchema(currency(code)).safeDecode(past).error?.issues)).toStrictEqual([
        negative,
      ]);
      expect(messages(tipSchema(currency(code)).safeDecode(-1e308).error?.issues)).toStrictEqual([
        negative,
      ]);
    },
  );

  it('keep a stored negative tip as written, which totals count as 0', () => {
    const field = parsedFieldGenericSchema(tipSchema(eur));
    expect(field.parse(-0.01)).toStrictEqual({ kind: 'invalid', raw: '-0.01' });
    expect(amountOrZero(field.parse(-0.01))).toBe(0);
    expect(field.parse('-5')).toStrictEqual({ kind: 'invalid', raw: '-5' });
  });

  it('decode a tip as an amount, which encodes as the number it is', () => {
    const tip = tipSchema(eur).decode('12.50');
    expect(inEur.encode(tip)).toBe(12.5);
  });

  it.each([
    ['JPY', '0', 0],
    ['JPY', '10000000000000', 10_000_000_000_000],
    ['EUR', '100000000000,00', 100_000_000_000],
    ['EUR', '-0', 0],
    ['KWD', '0.001', 0.001],
    ['CLF', '1000000000', 1_000_000_000],
  ])('read %j %j, a tip typed from 0 to the limit, as the tip %j', (code, text, tip) => {
    const typed = tipFromField(text, currency(code));
    expect(typed).toStrictEqual({ kind: 'valid', value: tip });
    expect(typed.kind === 'valid' && Object.is(typed.value, -0)).toBe(false);
  });

  it.each([
    ['JPY', '-1'],
    ['EUR', '-0,01'],
    ['KWD', ' -0.001 '],
    ['CLF', '-0.0001'],
    ['EUR', '-100000000000,01'],
    ['EUR', `-${'9'.repeat(400)}`],
  ])('read %j %j, a tip typed below 0, as negative, keeping the text', (code, text) => {
    expect(tipFromField(text, currency(code))).toStrictEqual({ kind: 'negative', raw: text });
  });

  it.each([
    ['JPY', '10000000000001', 10_000_000_000_000],
    ['EUR', '100000000000,01', 100_000_000_000],
    ['KWD', '10000000000.001', 10_000_000_000],
    ['CLF', '1000000000.0001', 1_000_000_000],
  ])(
    'read %j %j, a tip typed past the limit, as past the limit %j, keeping the text',
    (code, text, limit) => {
      expect(tipFromField(text, currency(code))).toStrictEqual({
        kind: 'pastLimit',
        raw: text,
        limit,
      });
    },
  );

  it.each([
    ['', { kind: 'empty' }],
    ['  ', { kind: 'empty' }],
    ['abc', { kind: 'invalid', raw: 'abc' }],
    ['-1e3', { kind: 'invalid', raw: '-1e3' }],
  ])('read %j, typed into a tip, as an amount reads it, %j', (text, read) => {
    expect(tipFromField(text, eur)).toStrictEqual(read);
  });
});

describe('the rate limit', () => {
  it('decodes a rate of 1,000,000,000, stored or typed', () => {
    expect(rateSchema.decode(MAX_RATE)).toBe(1_000_000_000);
    expect(rateFromField('1000000000')).toStrictEqual({ kind: 'valid', value: 1_000_000_000 });
  });

  it('refuses a rate past it, naming it', () => {
    const message =
      'must be at most 1000000000, the largest rate SplitSmart converts at; check the rate is 1 receipt-currency unit in the display currency';
    expect(RATE_PAST_LIMIT).toBe(message);
    expect(messages(rateSchema.safeDecode(1_000_000_000.5).error?.issues)).toStrictEqual([message]);
  });

  it('reads a stored rate past it as no rate, as the room does', () => {
    expect(rateSchema.nullable().catch(null).parse(1_000_000_000.5)).toBeNull();
  });

  it.each(['1000000000,5', '1000000001', '1'.padEnd(401, '0')])(
    'reads %j, a rate typed past it, as past the limit, keeping the text',
    (text) => {
      expect(rateFromField(text)).toStrictEqual({
        kind: 'pastLimit',
        raw: text,
        limit: 1_000_000_000,
      });
    },
  );
});
