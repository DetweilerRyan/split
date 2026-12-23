import { type Narrowable, narrowable } from './value';

/**
 * Anything a document can hold, shown as it's stored and checked by nothing. For a value only a
 * parent can check, such as an amount whose limits depend on a currency beside it: the parent's
 * `select` then checks it. It shows `undefined` when nothing was written.
 */
export function unknown(): Narrowable<unknown> {
  return narrowable((value) => value);
}
