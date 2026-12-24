import { type Check, type Narrowable, NONE, also, narrowable } from './value';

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
