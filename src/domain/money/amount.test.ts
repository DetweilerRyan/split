import { describe, expect, it } from 'vitest';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import { amountOrZero, amountSchema, rateSchema } from './amount';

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
