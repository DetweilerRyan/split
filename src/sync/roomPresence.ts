import type { Scheduler } from '@/utils/scheduler';

// Keeps this phone on a room's list of who's here, and follows that list, through the three
// functions of Convex's presence component (convex/presence.ts). It does what the component's
// `usePresence` hook does, outside React, where the room's connection lives. It knows nothing of
// Convex: the room's composition root binds it to Convex's client.

/** A room's list of who's here, as this phone reaches it. */
export type PresenceServer = {
  /** Says this phone is in the room, and gives the tokens to list the room and to leave it. */
  readonly heartbeat: (phone: {
    readonly userId: string;
    readonly sessionId: string;
    readonly interval: number;
  }) => Promise<{ readonly roomToken: string; readonly sessionToken: string }>;
  /** Calls `onList` with the room's list now and after each change. Returns a function that stops it. */
  readonly watch: (
    roomToken: string,
    onList: (list: readonly { readonly userId: string; readonly online: boolean }[]) => void,
  ) => () => void;
  /** Says this phone has left, so the others needn't wait for it to go quiet. */
  readonly disconnect: (sessionToken: string) => Promise<unknown>;
};

/**
 * Keeps `userId` on the room's list, with a heartbeat every `intervalMs`, and calls `onOnline` with
 * the ids of everyone online, this phone's included, now and as that changes. Returns a function
 * that takes this phone off the list and stops.
 */
export function keepHere(
  server: PresenceServer,
  phone: { readonly userId: string; readonly intervalMs: number },
  deps: { readonly scheduler: Pick<Scheduler, 'after'>; readonly randomUUID: () => string },
  onOnline: (userIds: readonly string[]) => void,
): () => void {
  const sessionId = deps.randomUUID();
  const state: {
    stopped: boolean;
    /** Whether a heartbeat is waiting for its answer, as one sent offline does until it's back. */
    beating: boolean;
    roomToken: string | null;
    sessionToken: string | null;
    unwatch: () => void;
    cancel: () => void;
  } = {
    stopped: false,
    beating: false,
    roomToken: null,
    sessionToken: null,
    unwatch: () => {},
    cancel: () => {},
  };

  function leave(sessionToken: string): void {
    // A phone that can't say it left is taken off when it goes quiet.
    server.disconnect(sessionToken).catch(() => {});
  }

  function follow(roomToken: string): void {
    if (roomToken === state.roomToken) return;
    state.unwatch();
    state.roomToken = roomToken;
    state.unwatch = server.watch(roomToken, (list) => {
      onOnline(list.filter(({ online }) => online).map(({ userId }) => userId));
    });
  }

  /** One heartbeat at a time, so a phone that was offline doesn't send every one it missed. */
  async function beat(): Promise<void> {
    if (state.beating) return;
    state.beating = true;
    try {
      const { userId, intervalMs: interval } = phone;
      const tokens = await server.heartbeat({ userId, sessionId, interval });
      if (state.stopped) leave(tokens.sessionToken);
      else {
        state.sessionToken = tokens.sessionToken;
        follow(tokens.roomToken);
      }
    } catch {
      // The next heartbeat tries again.
    } finally {
      state.beating = false;
    }
  }

  function tick(): void {
    void beat();
    state.cancel = deps.scheduler.after(phone.intervalMs, tick);
  }
  tick();

  return () => {
    state.stopped = true;
    state.cancel();
    state.unwatch();
    if (state.sessionToken !== null) leave(state.sessionToken);
  };
}
