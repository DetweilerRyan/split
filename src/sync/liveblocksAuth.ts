// How the browser gets the Liveblocks token it opens a room with: it asks the app's own token
// route, naming the room and its session user id, so it needs no Liveblocks key of its own.

import { z } from 'zod';

import {
  type SessionUserId,
  createSessionUserId,
  parseSessionUserId,
} from '@/domain/user/sessionUserId';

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

/** What the token route answers with a token. */
const issuedToken = z.object({ token: z.string() });

/** What Liveblocks' client takes from an auth callback when the request is refused for good. */
type Forbidden = { readonly error: 'forbidden'; readonly reason: string };

/** What the auth callback reaches outside itself for. The composition root passes the real ones. */
export type LiveblocksAuthEndpointDeps = SessionUserIdDeps & {
  /** Sends the request for a token, as the browser's `fetch` does. */
  readonly fetch: (
    url: string,
    init: {
      readonly method: 'POST';
      readonly headers: Readonly<Record<string, string>>;
      readonly body: string;
    },
  ) => Promise<Pick<Response, 'ok' | 'status' | 'text' | 'json'>>;
};

/**
 * Liveblocks' auth callback: it asks the token route for a token for `room`, through `deps`.
 * A 4xx answer other than 429 is refused for good, and Liveblocks' client stops trying. Any other
 * failure rejects, and the client tries again later.
 */
export function liveblocksAuthEndpoint(deps: LiveblocksAuthEndpointDeps) {
  return async (room?: string): Promise<{ readonly token: string } | Forbidden> => {
    const response = await deps.fetch(LIVEBLOCKS_AUTH_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room,
        userId: sessionUserId(deps),
      }),
    });
    // Asking again won't change a 4xx answer, except a 429, which says to wait.
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      return { error: 'forbidden', reason: await response.text() };
    }
    if (!response.ok) {
      throw new Error(
        `The token route answered "${String(response.status)}" with ${JSON.stringify(await response.text())}.`,
      );
    }
    return issuedToken.parse(await response.json());
  };
}
