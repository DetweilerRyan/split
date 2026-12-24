import { boolean } from './boolean';
import { listOf } from './list';
import { literal } from './literal';
import { mapOf } from './map';
import { number } from './number';
import { together } from './part';
import { recordOf } from './record';
import { setOf } from './set';
import { sortedSetOf } from './sortedSet';
import { string } from './string';
import {
  duration,
  instant,
  plainDate,
  plainDateTime,
  plainMonthDay,
  plainTime,
  plainYearMonth,
  zonedDateTime,
} from './temporal';
import { unknown } from './unknown';
import { addWins, either, removeWins } from './value';

// A document many phones change offline, described by composing parts, as a zod schema is
// composed. `shared` has the parts. A copy of a document merges with any other, as equals, and
// the functions below sync and store one. sharedDocument.readme.md says how to build on it. Import
// only this module from outside this folder: the rest of the folder is what it's built from.

/**
 * The parts a document is described with. Any part goes inside any other, and none knows where
 * it sits.
 */
export const shared = {
  string,
  number,
  boolean,
  literal,
  unknown,
  plainDate,
  plainDateTime,
  plainTime,
  plainYearMonth,
  plainMonthDay,
  instant,
  zonedDateTime,
  duration,
  record: recordOf,
  list: listOf,
  set: setOf,
  map: mapOf,
  sortedSet: sortedSetOf,
  either,
  addWins,
  removeWins,
  together,
} as const;

export {
  type SharedCopy,
  type Stored,
  type SyncMessage,
  compact,
  emptyCopy,
  isReadable,
  joinCopies,
  loadCopy,
  messageFor,
  receive,
  storable,
  versionOf,
} from './copy';
export type { Collection, Listed } from './entry';
export type { Keyed } from './map';
export type { Infer, Part, Recorded, Writes } from './part';
export type { Narrowable, Primitive, Resolve } from './value';
export { type Version, missing, readVersion } from './version';
