import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { blankOrGenericSchema } from './blankOrGeneric';

/** A codec from text to the whole number it spells, with its own message. */
const wholeNumber = z.codec(z.string(), z.int().nonnegative(), {
  decode: (text, payload) => {
    if (/^\d+$/.test(text)) return Number(text);
    payload.issues.push({ code: 'custom', input: text, message: 'must be a whole number' });
    return z.NEVER;
  },
  encode: String,
});

const field = blankOrGenericSchema(wholeNumber);

describe('blankOrGenericSchema', () => {
  it('decodes text through the codec, and encodes the value back through it', () => {
    expect(field.decode('42')).toBe(42);
    expect(field.encode(42)).toBe('42');
  });

  it.each(['', ' ', '\t\n'])(
    'decodes the blank text %j as empty, and encodes empty as empty',
    (text) => {
      expect(field.decode(text)).toBe('');
      expect(field.encode('')).toBe('');
    },
  );

  it("fails with the codec's own message, at the field's path", () => {
    const result = z.object({ count: field }).safeDecode({ count: 'forty-two' });
    expect(result.error?.issues).toEqual([
      { code: 'custom', message: 'must be a whole number', path: ['count'] },
    ]);
  });

  it('refuses to encode a value the codec would not', () => {
    expect(field.safeEncode(-1).success).toBe(false);
  });
});
