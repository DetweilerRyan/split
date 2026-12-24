// A room's list of the phones in it now, which convex/here.ts keeps. The app's screens and the
// server both read its limit from here.

/** The most phones a room lists at once. The server puts no phone past it on the list. */
export const MOST_PHONES_IN_A_ROOM = 200;

/** What the server refuses a phone with when the room's list is full, as its error's data. */
export const ROOM_IS_FULL = 'room-is-full';

/**
 * What the server refuses a phone with when its browser already has as many phones on the room's
 * list as one may, as its error's data. The room still has a place for others.
 */
export const BROWSER_HAS_TOO_MANY_PHONES = 'browser-has-too-many-phones';
