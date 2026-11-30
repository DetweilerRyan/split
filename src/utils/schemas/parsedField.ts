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
 * `input` as the text it was written as. A number reads as its digits; anything else that isn't
 * text, such as an object a peer stored, reads as `''`, never as `"[object Object]"`.
 */
function rawText(input: unknown): string {
  if (typeof input === 'string') return input;
  return typeof input === 'number' ? String(input) : '';
}

/**
 * A schema that reads any value through `codec` as a `ParsedField`, and never fails. A blank value
 * reads as `empty`, a value the codec decodes as `valid`, and anything else as `invalid`, keeping
 * its raw text. The key may be missing, so it fits in an object schema read from storage.
 */
export function parsedFieldSchema<T extends z.ZodType>(codec: T) {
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
