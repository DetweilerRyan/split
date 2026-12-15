import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { parsedFieldGenericSchema } from './parsedFieldGeneric';

/** A codec from text to the whole number it spells, for reading through the schema. */
const wholeNumber = z.codec(z.string().regex(/^\d+$/), z.int().nonnegative(), {
  decode: Number,
  encode: String,
});

const field = parsedFieldGenericSchema(wholeNumber);

describe('parsedFieldGenericSchema', () => {
  it('reads text the codec decodes as its value', () => {
    expect(field.parse('42')).toStrictEqual({ kind: 'valid', value: 42 });
  });

  it.each(['4 2', '-1', 'forty-two', ' 42'])(
    'keeps the text %j, which the codec refuses, as written',
    (text) => {
      expect(field.parse(text)).toStrictEqual({ kind: 'invalid', raw: text });
    },
  );

  it.each([undefined, null, '', '  ', '\n\t'])('reads %j as nothing written', (value) => {
    expect(field.parse(value)).toStrictEqual({ kind: 'empty' });
  });

  it('keeps a number a peer stored where text belongs as its digits', () => {
    expect(field.parse(7)).toStrictEqual({ kind: 'invalid', raw: '7' });
  });

  it.each([
    [true, 'true'],
    [false, 'false'],
    [{}, '{}'],
    [[1, 'two'], '[1,"two"]'],
    [{ amount: 42, note: 'tip' }, '{"amount":42,"note":"tip"}'],
    [{ toString: () => '42' }, '{}'],
  ])('keeps %j, which a peer stored where text belongs, as its JSON', (value, raw) => {
    expect(field.parse(value)).toStrictEqual({ kind: 'invalid', raw });
  });

  it('keeps a Temporal value a peer stored as the JSON it writes', () => {
    expect(field.parse(Temporal.PlainDate.from('2026-11-30'))).toStrictEqual({
      kind: 'invalid',
      raw: '"2026-11-30"',
    });
  });

  it.each([
    [BigInt(10), '10'],
    [{ big: BigInt(10) }, '[object Object]'],
  ])('keeps %s, which JSON cannot write, as String gives it', (value, raw) => {
    expect(field.parse(value)).toStrictEqual({ kind: 'invalid', raw });
  });

  it('reads a missing key in an object schema as nothing written', () => {
    const meta = z.object({ count: field });
    expect(meta.parse({})).toStrictEqual({ count: { kind: 'empty' } });
  });
});
