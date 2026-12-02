import { describe, expect, it } from 'vitest';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import {
  amountFromField,
  amountOrZero,
  amountSchema,
  fieldText,
  formatRate,
  rateFromField,
  rateSchema,
} from './amount';

describe('amountSchema', () => {
  it.each([
    [12.5, 12.5],
    [-3, -3],
    [0, 0],
    ['12.5', 12.5],
    [' 7 ', 7],
    ['-0.25', -0.25],
  ])('decodes %j as the amount %j', (written, amount) => {
    expect(amountSchema.decode(written)).toBe(amount);
  });

  it.each([-0, '-0'])('decodes minus zero, %j, as 0', (written) => {
    expect(Object.is(amountSchema.decode(written), 0)).toBe(true);
  });

  it.each(['', '   ', 'abc', '1,5', '12 EUR', 'Infinity', Infinity, -Infinity, Number.NaN])(
    'refuses %j, which holds no finite number',
    (written) => {
      expect(amountSchema.safeDecode(written).success).toBe(false);
    },
  );

  it('encodes an amount as the number it is', () => {
    expect(amountSchema.encode(amountSchema.decode('19.99'))).toBe(19.99);
  });

  it('keeps an amount typed in a form that does not decode as it was typed', () => {
    const field = parsedFieldGenericSchema(amountSchema);
    expect(field.parse('12,50')).toStrictEqual({ kind: 'invalid', raw: '12,50' });
    expect(field.parse('12.50')).toStrictEqual({ kind: 'valid', value: 12.5 });
    expect(field.parse('')).toStrictEqual({ kind: 'empty' });
  });
});

describe('amountOrZero', () => {
  const field = parsedFieldGenericSchema(amountSchema);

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
    expect(amountFromField(text)).toStrictEqual({ kind: 'valid', value: amount });
  });

  it.each(['', '   '])('reads %j, a blank field, as no amount', (text) => {
    expect(amountFromField(text)).toStrictEqual({ kind: 'empty' });
  });

  it.each(['abc', '1.234,56', '1,234.56', '1e3', '12 EUR', '1.2.3'])(
    'keeps %j, which is no number as a person types one, as it was typed',
    (text) => {
      expect(amountFromField(text)).toStrictEqual({ kind: 'invalid', raw: text });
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
