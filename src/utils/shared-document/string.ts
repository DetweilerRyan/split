import { type Check, type Narrowable, NONE, also, narrowable } from './value';

/** Text, which can be narrowed by its length or a pattern before anything else is said of it. */
export type TextPrimitive = Narrowable<string> & {
  /** At least this many characters. */
  readonly min: (length: number) => TextPrimitive;
  /** At most this many characters. */
  readonly max: (length: number) => TextPrimitive;
  /** Text the pattern matches. */
  readonly regex: (pattern: Readonly<RegExp>) => TextPrimitive;
};

function textOf(check: Check<string>): TextPrimitive {
  return {
    ...narrowable(check),
    min: (length) => textOf(also(check, (value) => value.length >= length)),
    max: (length) => textOf(also(check, (value) => value.length <= length)),
    regex: (pattern) =>
      // A pattern with the `g` or `y` flag remembers where it stopped, so each test starts a new one.
      textOf(also(check, (value) => new RegExp(pattern.source, pattern.flags).test(value))),
  };
}

/** Text. */
export function string(): TextPrimitive {
  return textOf((value) => (typeof value === 'string' ? value : NONE));
}
