import { z } from 'zod';

/**
 * A codec from text to `''` or what `codec` decodes it to. Blank text, empty or only white space,
 * decodes to `''`, which means nothing written. Other text decodes through `codec`, and fails with
 * `codec`'s own messages, so one such as "must be a website" reaches the caller rather than zod's
 * "Invalid input". `''` encodes to `''`, and anything else through `codec`.
 */
export function blankOrGenericSchema<T extends z.ZodCodec<z.ZodString, z.ZodType>>(codec: T) {
  // `z.custom` keeps the decoded type as it is, where `codec.out` would type what encoding gets as
  // its input, such as text without its brand.
  const blankOrDecoded = z.custom<'' | z.output<T>>(
    (value) => value === '' || codec.out.safeParse(value).success,
  );
  return z.codec(z.string(), blankOrDecoded, {
    decode: (text, payload): '' | z.output<T> => {
      if (text.trim() === '') return '';
      // `safeParse` decodes, as `safeDecode` would, and takes text where `T`'s input is generic.
      const decoded = codec.safeParse(text);
      if (decoded.success) return decoded.data;
      for (const { message, path } of decoded.error.issues) {
        payload.issues.push({ code: 'custom', input: text, message, path: [...path] });
      }
      return z.NEVER;
    },
    encode: (value) => (value === '' ? '' : codec.encode(value)),
  });
}
