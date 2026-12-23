import { writtenIn } from './copy';
import { type Part, type Writes, partOf, remembered } from './part';

// What every part that holds one value is: text, a number, true or false, a date or a time, each
// in a file of its own. A value is replaced whole. Where phones wrote one without hearing each
// other, every write is kept, and the part's resolver picks which shows.

/** What a check gives for a value it refuses. */
export const NONE: unique symbol = Symbol('none');
/** A value that passed a check, or `NONE` when it didn't. */
type Checked<T> = T | typeof NONE;
export type Check<T> = (value: unknown) => Checked<T>;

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
 * A value part whose type can still be narrowed. Say `.brand`, then `.nullable`, before
 * `.fallback` and `.resolve`, which each speak of the type they're given.
 */
export type Narrowable<T> = Primitive<T> & {
  /**
   * This part, taking null too. A brand goes before it: its function gives null for a value it
   * refuses, so it couldn't say that null itself is fine.
   */
  readonly nullable: () => Primitive<T | null>;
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
      init: ({ path }, value) =>
        spec.check(value) === NONE ? null : [{ kind: 'set', path, value }],
    }),
    [checks]: spec.check,
    fallback: (value) => primitive({ ...spec, rest: () => value }),
    resolve: (resolve) => primitive({ ...spec, resolve }),
  };
}

/** The part that takes what `check` passes, with nothing yet said of how it resolves. */
export function narrowable<T>(check: Check<T>): Narrowable<T> {
  return {
    ...primitive({ check, resolve: either, rest: () => undefined }),
    nullable: () =>
      primitive<T | null, undefined>({
        check: (value) => (value === null ? null : check(value)),
        resolve: either,
        rest: () => undefined,
      }),
    brand: <Brand extends T>(parse?: (value: T) => Brand | null) =>
      narrowable<Brand>((value) => {
        const checked = check(value);
        if (checked === NONE) return NONE;
        // oxlint-disable-next-line typescript/consistent-type-assertions -- with no `parse`, the caller states that the checks so far earn the brand, as `.brand()` does in zod. value.test.ts checks both forms.
        if (parse === undefined) return checked as Brand;
        return parse(checked) ?? NONE;
      }),
  };
}

/** `check`, and `passes` too. */
export function also<T>(check: Check<T>, passes: (value: T) => boolean): Check<T> {
  return (value) => {
    const checked = check(value);
    return checked !== NONE && passes(checked) ? checked : NONE;
  };
}

/** `value` as `part` would show it, or undefined when it fails the part's checks. */
export function checkedBy<T>(part: Primitive<T, unknown>, value: unknown): T | undefined {
  const checked = part[checks](value);
  return checked === NONE ? undefined : checked;
}
