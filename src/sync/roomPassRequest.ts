// How the browser asks the app's pass route for the pass it opens a room with. It names the room
// and this device's session user id.

import { LAST_PASS_HEADER } from '@/domain/room/roomPass';
import {
  type SessionUserId,
  createSessionUserId,
  parseSessionUserId,
} from '@/domain/user/sessionUserId';

import { ROOM_PASS_PATH, type RoomPassDeps } from './roomPassKeeper';
import { type RoomTokenFetch, requestRoomToken } from './roomToken';

/** The `localStorage` key this device's session user id is kept under. */
export const SESSION_USER_ID_KEY = 'splitsmart-session-user-id';

/** The storage a session user id is kept in: `localStorage`, or a fake in tests. */
type IdStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Where `sessionUserId` keeps the id, and what makes a new one. */
export type SessionUserIdDeps = {
  /** The storage this device's session user id is kept in. */
  readonly storage: () => IdStorage;
  /** Makes a version 4 UUID, for a new session user id. */
  readonly randomUUID: () => string;
};

/**
 * This device's session user id, made from `deps.randomUUID` and kept in `deps.storage` the first
 * time. A kept value that isn't one is replaced. When storage can't be reached or refuses the
 * write, as when a browser blocks site data, the id lasts only this call.
 */
export function sessionUserId(deps: SessionUserIdDeps): SessionUserId {
  const { storage, randomUUID } = deps;
  try {
    const kept = parseSessionUserId(storage().getItem(SESSION_USER_ID_KEY));
    if (kept !== null) return kept;
  } catch {
    // Unreadable: make one, as above.
  }
  const made = createSessionUserId(randomUUID);
  try {
    storage().setItem(SESSION_USER_ID_KEY, made);
  } catch {
    // Kept for this call only, as above.
  }
  return made;
}

/** What asking for a pass reaches outside itself for. The composition root passes the real ones. */
export type RoomPassRequestDeps = SessionUserIdDeps & {
  /** Sends the request for a pass, as the browser's `fetch` does. */
  readonly fetch: RoomTokenFetch;
};

/**
 * What asks the pass route for a pass to `room`, once each call, as a `roomPassKeeper` takes it.
 * It sends the phone's last pass too, so a browser that keeps no cookies keeps its id.
 */
export function roomPassRequest(
  room: string,
  deps: RoomPassRequestDeps,
): RoomPassDeps['askForPass'] {
  return async function askForPass({ last, signal }) {
    return requestRoomToken(
      deps.fetch,
      ROOM_PASS_PATH,
      { room, userId: sessionUserId(deps) },
      { signal, ...(last === null ? {} : { headers: { [LAST_PASS_HEADER]: last } }) },
    );
  };
}
