import { type Narrowable, NONE, narrowable } from './value';

/** True or false. */
export function boolean(): Narrowable<boolean> {
  return narrowable((value) => (typeof value === 'boolean' ? value : NONE));
}
