import { ConvexError } from 'convex/values';

import type { RoomId } from '@/domain/room/roomId';

import { api } from '../../../../convex/_generated/api';

// Binds a room's sync to the functions in convex/rooms.ts, through Convex's client, for the
// room's composition root. It says what it gives in its own terms, since only a root imports
// src/sync/: the root passes each to the room's sync, which takes exactly these shapes.
// convexRoom.meta.md has the reasons; read it only when changing or questioning this file.

/**
 * What this reads of Convex's client, written out here, since only a composition root imports
 * `convex/react`. The root passes Convex's client, and the compiler checks it against this.
 */
type Client = {
  readonly watchQuery: (
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
    query: typeof api.rooms.get,
    args: { readonly roomId: string },
  ) => {
    readonly localQueryResult: () => ArrayBuffer | null | undefined;
    readonly onUpdate: (listener: () => void) => () => void;
  };
  readonly mutation: (
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
    mutation: typeof api.rooms.push,
    args: { readonly roomId: string; readonly update: ArrayBuffer },
  ) => Promise<unknown>;
  readonly connectionState: () => {
    readonly isWebSocketConnected: boolean;
    readonly hasEverConnected: boolean;
  };
  readonly subscribeToConnectionState: (listener: () => void) => () => void;
};

/** What this reads of the browser: whether it's online, and when that changes. */
type Browser = {
  readonly navigator: Pick<Navigator, 'onLine'>;
  readonly addEventListener: (event: 'online' | 'offline', listener: () => void) => void;
  readonly removeEventListener: (event: 'online' | 'offline', listener: () => void) => void;
};

/** The server's copy of one room's document: a watch on it, and a way to send it an update. */
type DocServer = {
  readonly watch: (onDoc: (doc: ArrayBuffer | null) => void) => () => void;
  /**
   * Settles once the server has answered: with `refused` for an update it won't take, and by
   * rejecting when the call failed for another reason, which may pass.
   */
  readonly push: (
    update: Readonly<Uint8Array>,
  ) => Promise<{ readonly kind: 'taken' } | { readonly kind: 'refused'; readonly reason: unknown }>;
};

/** Whether this phone reaches the server now and whether it ever has, and when that may change. */
type Link = {
  readonly state: () => { readonly connected: boolean; readonly everConnected: boolean };
  readonly subscribe: (listener: () => void) => () => void;
};

/**
 * The server's copy of `roomId`'s document, on Convex. A read Convex fails, as when its function
 * throws, is passed to `onError`, and the room hears nothing.
 */
export function convexRoomDocServer(
  client: Client,
  roomId: RoomId,
  onError: (error: unknown) => void,
): DocServer {
  return {
    watch(onDoc) {
      const watch = client.watchQuery(api.rooms.get, { roomId });
      function read(): void {
        // Convex's client throws a failed query's error from here, inside its own listeners.
        try {
          const doc = watch.localQueryResult();
          if (doc !== undefined) onDoc(doc);
        } catch (error) {
          onError(error);
        }
      }
      const unwatch = watch.onUpdate(read);
      // An answer Convex already holds, as for a room opened again, comes with no update.
      read();
      return unwatch;
    },
    // Convex takes bytes as an `ArrayBuffer` of exactly them.
    async push(update) {
      try {
        await client.mutation(api.rooms.push, { roomId, update: update.slice().buffer });
        return { kind: 'taken' };
      } catch (error) {
        // A `ConvexError` is the function's own refusal, with its code. Anything else is another
        // error the server answered the call with, such as one the function threw. A call the
        // server never answered doesn't come here: Convex's client sends it again once it
        // reconnects.
        if (error instanceof ConvexError) return { kind: 'refused', reason: error };
        throw error;
      }
    },
  };
}

/**
 * Whether this phone reaches Convex, as its client and `browser` say. Convex's client doesn't hear
 * the browser go offline: it goes on calling its socket open until the server has been quiet for
 * a minute. The browser's own events say so sooner.
 */
export function convexLink(client: Client, browser: Browser): Link {
  return {
    state() {
      const { isWebSocketConnected, hasEverConnected } = client.connectionState();
      return {
        connected: isWebSocketConnected && browser.navigator.onLine,
        everConnected: hasEverConnected,
      };
    },
    subscribe(listener) {
      const unsubscribe = client.subscribeToConnectionState(listener);
      browser.addEventListener('online', listener);
      browser.addEventListener('offline', listener);
      return () => {
        unsubscribe();
        browser.removeEventListener('online', listener);
        browser.removeEventListener('offline', listener);
      };
    },
  };
}
