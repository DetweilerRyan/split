import { z } from 'zod';

/**
 * A free-text field read through its codec: the decoded value, nothing written, or the text as
 * written when it doesn't decode, so the person can still see and correct it.
 */
export type ParsedField<T> =
  | { readonly kind: 'valid'; readonly value: T }
  | { readonly kind: 'empty' }
  | { readonly kind: 'invalid'; readonly raw: string };

/** Whether `input` holds nothing: missing, `null`, or text of only white space. */
function isBlank(input: unknown): boolean {
  return (
    input === undefined || input === null || (typeof input === 'string' && input.trim() === '')
  );
}

/**
 * `input` as text a person can read, so a value a peer stored where text belongs stays visible
 * rather than being hidden and then written over. Text reads as itself, an object, array or
 * boolean as its JSON, never as `"[object Object]"`, and anything else, such as a number, as
 * `String` gives it.
 */
function rawText(input: unknown): string {
  if (typeof input === 'string') return input;
  if (typeof input === 'boolean' || (typeof input === 'object' && input !== null)) {
    try {
      return JSON.stringify(input);
    } catch {
      // An object JSON can't write, such as one holding a bigint, reads as `String` gives it.
    }
  }
  return String(input);
}

/**
 * A schema that reads any value through `codec` as a `ParsedField`, and never fails. A blank value
 * reads as `empty`, a value the codec decodes as `valid`, and anything else as `invalid`, keeping
 * its raw text. The key may be missing, so it fits in an object schema read from storage.
 *
 * It only reads: its transform runs one way, so `encode` on it throws. Write a value through the
 * bare codec, with `codec.encode(value)`.
 */
/**
 * Reads a field that a shared document holds as what it is, such as a date or a URL, which `held`
 * checks. Text is what somebody wrote that didn't read as one, kept as `invalid` so they can see
 * and correct it: it's never read again here. Anything else `held` refuses is `empty`.
 */
export function heldFieldGenericSchema<T extends z.ZodType>(held: T) {
  return z
    .unknown()
    .optional()
    .transform((input): ParsedField<z.output<T>> => {
      if (isBlank(input)) return { kind: 'empty' };
      if (typeof input === 'string') return { kind: 'invalid', raw: input };
      const read = held.safeParse(input);
      return read.success ? { kind: 'valid', value: read.data } : { kind: 'empty' };
    });
}

export function parsedFieldGenericSchema<T extends z.ZodType>(codec: T) {
  return z
    .unknown()
    .optional()
    .transform((input): ParsedField<z.output<T>> => {
      if (isBlank(input)) return { kind: 'empty' };
      const decoded = codec.safeParse(input);
      return decoded.success
        ? { kind: 'valid', value: decoded.data }
        : { kind: 'invalid', raw: rawText(input) };
    });
}
