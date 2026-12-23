import { writtenIn } from './copy';
import { type Part, type Writes, core, partOf, remembered } from './part';

// The parts that hold one value: text, a number, true or false, a date or a time, and any of
// those narrowed by a check or a brand. A value is replaced whole. Where phones wrote one without
// hearing each other, every write is kept, and the part's resolver picks which shows.

const NONE: unique symbol = Symbol('none');
/** A value that passed a check, or `NONE` when it didn't. */
type Checked<T> = T | typeof NONE;
type Check<T> = (value: unknown) => Checked<T>;

/**
 * Which to show of the writes phones made without hearing each other. It gets those that pass
 * the part's checks, at least one, in an order every copy shares, which says nothing of which was
 * written first. Give the same answer for the same values, and read nothing else.
 */
export type Resolve<T> = (written: readonly [T, ...(readonly T[])]) => T;

/**
 * The write from the phone whose id sorts last, which is no better than chance. What a value
 * shows unless it says otherwise.
 */
export function either<T>(written: readonly [T, ...(readonly T[])]): T {
  // Not `at(-1) ?? …`, which would pass over a last write of null.
  return written.reduce((_, last) => last);
}

/** In, if any write says so: a set's or a list's rule when adding should beat removing. */
export function addWins(written: readonly [boolean, ...(readonly boolean[])]): boolean {
  return written.some(Boolean);
}

/** Out, if any write says so: a set's or a list's rule when removing should beat adding. */
export function removeWins(written: readonly [boolean, ...(readonly boolean[])]): boolean {
  return written.every(Boolean);
}

type Spec<T, Rest> = {
  readonly check: Check<T>;
  readonly resolve: Resolve<T>;
  /** What shows when no write passes the checks, or none was made. */
  readonly rest: () => Rest;
};

export const checks: unique symbol = Symbol('checks');

type PrimitiveHandle<T> = {
  /** Writes the value. Refuses one that fails the part's checks. */
  readonly set: (value: T) => Writes | null;
};

/** A part that holds one value of `T`. It shows `Rest` when it holds none that passes its checks. */
export type Primitive<T, Rest = undefined> = Part<T | Rest, PrimitiveHandle<T>, T> & {
  /** `value` if it passes this part's checks, as the part would show it. */
  readonly [checks]: Check<T>;
  /** What shows when no write passes the checks, or none was made. */
  readonly fallback: (value: T) => Primitive<T, T>;
  /**
   * How to choose among writes made at once. `either`, unless this says. What it gives shows as
   * it is, with no further check.
   */
  readonly resolve: (pick: Resolve<T>) => Primitive<T, Rest>;
};

/**
 * A value part whose type can still be narrowed. Say `.brand` and `.nullable` before `.fallback`
 * and `.resolve`, which each speak of the type they're given.
 */
export type Narrowable<T> = Primitive<T> & {
  /** This part, taking null too. */
  readonly nullable: () => Narrowable<T | null>;
  /**
   * This part, as a branded type. With `parse`, a value earns the brand when `parse` gives one,
   * and shows as what it gave: pass a function that gives back what it's given when that's
   * already right. Without, the checks so far are taken to earn it.
   */
  readonly brand: <Brand extends T>(parse?: (value: T) => Brand | null) => Narrowable<Brand>;
};

function isFilled<T>(list: readonly T[]): list is readonly [T, ...(readonly T[])] {
  return list.length > 0;
}

function primitive<T, Rest>(spec: Spec<T, Rest>): Primitive<T, Rest> {
  const part = {};
  return {
    ...partOf<T | Rest, PrimitiveHandle<T>, T>({
      read: (node) =>
        remembered(part, node?.cell, () => {
          const passed = writtenIn(node?.cell ?? []).flatMap((value) => {
            const checked = spec.check(value);
            return checked === NONE ? [] : [checked];
          });
          return isFilled(passed) ? spec.resolve(passed) : spec.rest();
        }),
      handle: ({ path, isIn }) => ({
        set: (value) =>
          isIn && spec.check(value) !== NONE ? [{ kind: 'set', path, value }] : null,
      }),
      init: (path, value) => (spec.check(value) === NONE ? null : [{ kind: 'set', path, value }]),
    }),
    [checks]: spec.check,
    fallback: (value) => primitive({ ...spec, rest: () => value }),
    resolve: (resolve) => primitive({ ...spec, resolve }),
  };
}

/** The part that takes what `check` passes, with nothing yet said of how it resolves. */
function narrowable<T>(check: Check<T>): Narrowable<T> {
  return {
    ...primitive({ check, resolve: either, rest: () => undefined }),
    nullable: () => narrowable<T | null>((value) => (value === null ? null : check(value))),
    brand: <Brand extends T>(parse?: (value: T) => Brand | null) =>
      narrowable<Brand>((value) => {
        const checked = check(value);
        if (checked === NONE) return NONE;
        // oxlint-disable-next-line typescript/consistent-type-assertions -- with no `parse`, the caller states that the checks so far earn the brand, as `.brand()` does in zod. primitive.test.ts checks both forms.
        if (parse === undefined) return checked as Brand;
        return parse(checked) ?? NONE;
      }),
  };
}

function also<T>(check: Check<T>, passes: (value: T) => boolean): Check<T> {
  return (value) => {
    const checked = check(value);
    return checked !== NONE && passes(checked) ? checked : NONE;
  };
}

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

/** A number, which can be narrowed to whole ones or a range before anything else is said of it. */
export type NumberPrimitive = Narrowable<number> & {
  /** A whole number. */
  readonly int: () => NumberPrimitive;
  /** At least this. */
  readonly min: (least: number) => NumberPrimitive;
  /** At most this. */
  readonly max: (most: number) => NumberPrimitive;
};

function numberOf(check: Check<number>): NumberPrimitive {
  return {
    ...narrowable(check),
    int: () => numberOf(also(check, Number.isInteger)),
    min: (least) => numberOf(also(check, (value) => value >= least)),
    max: (most) => numberOf(also(check, (value) => value <= most)),
  };
}

/** A number: never `NaN` or an infinity, which a document can't hold. */
export function number(): NumberPrimitive {
  return numberOf((value) => (typeof value === 'number' && Number.isFinite(value) ? value : NONE));
}

/** True or false. */
export function boolean(): Narrowable<boolean> {
  return narrowable((value) => (typeof value === 'boolean' ? value : NONE));
}

/** One of `values`, each text, a number, true, false or null. */
export function literal<const Values extends readonly (string | number | boolean | null)[]>(
  ...values: Values
): Narrowable<Values[number]> {
  return narrowable<Values[number]>((value) => {
    // Not `find`, whose answer for none found is one a literal of null couldn't be told from.
    for (const each of values) if (each === value) return each;
    return NONE;
  });
}

/**
 * Anything a document can hold, shown as it's stored and checked by nothing. For a value only a
 * parent can check, such as an amount whose limits depend on a currency beside it: the parent's
 * `select` then checks it. It shows `undefined` when nothing was written.
 */
export function unknown(): Narrowable<unknown> {
  return narrowable((value) => value);
}

/** A part that holds one of a class's values, such as a `Temporal` date. */
function instanceOf<T>(isOne: (value: unknown) => value is T): Narrowable<T> {
  return narrowable((value) => (isOne(value) ? value : NONE));
}

// A date or a time, held as the `Temporal` object it is, in the ISO calendar. held.ts says how
// each is stored.

export function plainDate(): Narrowable<Temporal.PlainDate> {
  return instanceOf((value) => value instanceof Temporal.PlainDate);
}

export function plainDateTime(): Narrowable<Temporal.PlainDateTime> {
  return instanceOf((value) => value instanceof Temporal.PlainDateTime);
}

export function plainTime(): Narrowable<Temporal.PlainTime> {
  return instanceOf((value) => value instanceof Temporal.PlainTime);
}

export function plainYearMonth(): Narrowable<Temporal.PlainYearMonth> {
  return instanceOf((value) => value instanceof Temporal.PlainYearMonth);
}

export function plainMonthDay(): Narrowable<Temporal.PlainMonthDay> {
  return instanceOf((value) => value instanceof Temporal.PlainMonthDay);
}

export function instant(): Narrowable<Temporal.Instant> {
  return instanceOf((value) => value instanceof Temporal.Instant);
}

export function zonedDateTime(): Narrowable<Temporal.ZonedDateTime> {
  return instanceOf((value) => value instanceof Temporal.ZonedDateTime);
}

export function duration(): Narrowable<Temporal.Duration> {
  return instanceOf((value) => value instanceof Temporal.Duration);
}

/** `value` as `part` would show it, or undefined when it fails the part's checks. */
export function checkedBy<T>(part: Primitive<T, unknown>, value: unknown): T | undefined {
  const checked = part[checks](value);
  return checked === NONE ? undefined : checked;
}

export { core };
