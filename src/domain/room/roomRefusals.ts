// Why the server refuses a call to a room, as it says so: each is the data of a `ConvexError`,
// which Convex passes on to the caller as it is. It hides any other error's text in production.

/** The caller has no pass that opens the room. */
export const NO_PASS = 'no-pass';

/** The room to make exists already. */
export const ROOM_EXISTS = 'room-exists';

/** The update depends on edits it doesn't hold and the server lacks, so it can't be merged. */
export const UPDATE_IS_INCOMPLETE = 'update-is-incomplete';

/** The room's document would pass `MOST_ROOM_BYTES`. */
export const ROOM_IS_TOO_LARGE = 'room-is-too-large';

/**
 * The most a room's document may take, with its state vector, in bytes. It keeps a room well
 * under the 1 MiB Convex holds in one row, so the server says no in its own words.
 */
export const MOST_ROOM_BYTES = 768 * 1024;
