import { type Narrowable, NONE, narrowable } from './value';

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
