import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { parsedFieldSchema } from './parsedField';

/** A codec from text to the whole number it spells, for reading through the schema. */
const wholeNumber = z.codec(z.string().regex(/^\d+$/), z.int().nonnegative(), {
  decode: Number,
  encode: String,
});

const field = parsedFieldSchema(wholeNumber);

describe('parsedFieldSchema', () => {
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

  it.each([true, {}, [1], { toString: () => '42' }])(
    'keeps %j, which is neither text nor a number, as invalid with no text',
    (value) => {
      expect(field.parse(value)).toStrictEqual({ kind: 'invalid', raw: '' });
    },
  );

  it('reads a missing key in an object schema as nothing written', () => {
    const meta = z.object({ count: field });
    expect(meta.parse({})).toStrictEqual({ count: { kind: 'empty' } });
  });
});
