// How the browser gets the Liveblocks token it opens a room with: it asks the app's own token
// route, naming the room and its session user id, so it needs no Liveblocks key of its own.

import {
  type SessionUserId,
  createSessionUserId,
  parseSessionUserId,
} from '@/domain/user/sessionUserId';

import { type RoomTokenFetch, requestRoomToken } from './roomToken';

/** The app's route that issues Liveblocks tokens. */
export const LIVEBLOCKS_AUTH_PATH = '/api/liveblocks-auth';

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
 * write, as when a browser blocks site data, the id lasts only this call. Liveblocks then counts
 * the next call as another user.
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

/** What Liveblocks' client takes from an auth callback when the request is refused for good. */
type Forbidden = { readonly error: 'forbidden'; readonly reason: string };

/** What the auth callback reaches outside itself for. The composition root passes the real ones. */
export type LiveblocksAuthEndpointDeps = SessionUserIdDeps & {
  /** Sends the request for a token, as the browser's `fetch` does. */
  readonly fetch: RoomTokenFetch;
};

/**
 * Liveblocks' auth callback: it asks the token route for a token for `room`, through `deps`.
 * When the route refuses for good, Liveblocks' client stops trying. Any other failure rejects, and
 * the client tries again later.
 */
export function liveblocksAuthEndpoint(deps: LiveblocksAuthEndpointDeps) {
  return async (room?: string): Promise<{ readonly token: string } | Forbidden> => {
    const answer = await requestRoomToken(deps.fetch, LIVEBLOCKS_AUTH_PATH, {
      room,
      userId: sessionUserId(deps),
    });
    return answer.status === 'issued'
      ? { token: answer.token }
      : { error: 'forbidden', reason: answer.reason };
  };
}
