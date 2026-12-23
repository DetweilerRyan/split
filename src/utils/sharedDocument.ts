import { listOf, recordOf, setOf } from './_shared-document/collection';
import { together } from './_shared-document/part';
import {
  addWins,
  boolean,
  duration,
  either,
  instant,
  literal,
  number,
  plainDate,
  plainDateTime,
  plainMonthDay,
  plainTime,
  plainYearMonth,
  removeWins,
  string,
  unknown,
  zonedDateTime,
} from './_shared-document/primitive';

// A document many phones change offline, described by composing parts, as a zod schema is
// composed. `shared` has the parts. A copy of a document merges with any other, as equals, and
// the functions below sync and store one. sharedDocument.readme.md says how to build on it. Import
// only this module: what it's built from is in _shared-document/.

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
} from './_shared-document/copy';
export type { Collection, Listed } from './_shared-document/collection';
export type { Infer, Part, Recorded, Writes } from './_shared-document/part';
export type { Narrowable, Primitive, Resolve } from './_shared-document/primitive';
export { type Version, missing, readVersion } from './_shared-document/version';
