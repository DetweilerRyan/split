import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { parsedFieldGenericSchema } from './parsedFieldGeneric';

/** A codec from text to the whole number it spells, for reading through the schema. */
const wholeNumber = z.codec(z.string().regex(/^\d+$/), z.int().nonnegative(), {
  decode: Number,
  encode: String,
});

const field = parsedFieldGenericSchema(wholeNumber);

/** White space a person might type, or leave, around a value. */
const space = fc.string({ unit: fc.constantFrom(' ', '\t', '\n', ' ') });

/** Text that holds something besides white space: a digit, then anything around it. */
const written = fc
  .tuple(fc.string(), fc.integer({ min: 0, max: 9 }), fc.string())
  .map(([before, digit, after]) => `${before}${digit}${after}`);

describe('parsedFieldGenericSchema', () => {
  // An agreement check: it works out its answer through the codec, as the schema does. The
  // example tests in parsedField.test.ts pin the answers themselves.
  it('agrees with the codec on text that holds something, keeping what it refuses as written', () => {
    fc.assert(
      fc.property(written, (text) => {
        const decoded = wholeNumber.safeDecode(text);
        expect(field.parse(text)).toStrictEqual(
          decoded.success ? { kind: 'valid', value: decoded.data } : { kind: 'invalid', raw: text },
        );
      }),
    );
  });

  it('reads back the value it decoded from what the codec encodes', () => {
    fc.assert(
      fc.property(fc.nat(), (number) => {
        expect(field.parse(wholeNumber.encode(number))).toStrictEqual({
          kind: 'valid',
          value: number,
        });
      }),
    );
  });

  it('reads blank text as nothing written', () => {
    fc.assert(
      fc.property(space, (text) => {
        expect(field.parse(text)).toStrictEqual({ kind: 'empty' });
      }),
    );
  });

  it('never fails, whatever a peer stored', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(['valid', 'empty', 'invalid']).toContain(field.parse(value).kind);
      }),
    );
  });
});
