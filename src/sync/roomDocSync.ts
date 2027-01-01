import * as Y from 'yjs';

import { type Scheduler, timerDelay } from '@/utils/scheduler';

// Keeps a phone's copy of a room's Yjs document in step with the server's: it takes each document
// the server sends, and sends the server what it lacks of this phone's edits. It knows nothing of
// what the server is: the room's composition root binds it to the data service's client.
//
// It sends a phone's whole difference from the server each time, so it relies on that difference
// being complete. A saved copy that lost an edit other edits build on never is, and the server
// refuses every push from it.
//
// The reasons behind it are in roomDocSync.meta.md. Read that only when changing or questioning
// this file.

/** The server's copy of one room's document, as this phone reaches it. */
export type RoomDocServer = {
  /**
   * Calls `onDoc` with the room's whole document, as one Yjs update, now and after each change, or
   * with null for a room nothing was written to. Returns a function that stops it.
   */
  readonly watch: (onDoc: (doc: ArrayBuffer | null) => void) => () => void;
  /**
   * Sends an update for the server to merge. Whoever implements this keeps it while the phone is
   * offline and sends it once it's back, so this settles only when the server has answered. It
   * rejects when the server answered with an error that isn't a refusal, such as one its own code
   * threw. Whoever implements this sends again, unasked, a call the server never answered.
   */
  readonly push: (update: Readonly<Uint8Array>) => Promise<PushAnswer>;
};

/** What the server decided about an update it was sent. */
export type PushAnswer =
  | { readonly kind: 'taken' }
  /** The server won't take this update, and sending it again unchanged won't change that. */
  | { readonly kind: 'refused'; readonly reason: unknown };

/** How long a failed push waits before it goes again. Each wait is one a timer keeps. */
export type SyncRoomDocConfig = {
  /**
   * The waits in milliseconds, in turn, for the first failures since a push was last taken: the
   * first after one failure, the second after the next, and so on.
   */
  readonly retryAfterMs: readonly number[];
  /** The wait in milliseconds after every failure past those, however many there are. */
  readonly thenEveryMs: number;
};

/** The services a sync reaches: the room's server, and a timer. */
export type SyncRoomDocDeps = {
  readonly server: RoomDocServer;
  /** Times the wait before a failed push goes again. */
  readonly scheduler: Pick<Scheduler, 'after'>;
};

/** A phone's sync of one room's document with the server. */
export type RoomDocSync = {
  /** Whether the server has every edit this phone made. */
  readonly idle: () => boolean;
  /** Calls `listener` each time `idle` may have changed. Returns a function that stops it. */
  readonly onChange: (listener: () => void) => () => void;
  /** Stops watching and sending, for good. Edits not yet sent stay on the phone. */
  readonly stop: () => void;
};

/**
 * Applies the server's document to `doc`, marked as `origin`'s, and gives what the server holds
 * as a Yjs state vector: an empty document's for a room nothing was written to.
 */
function taken(doc: Y.Doc, bytes: ArrayBuffer | null, origin: symbol): Uint8Array {
  if (bytes === null) return Y.encodeStateVector(new Y.Doc());
  const update = new Uint8Array(bytes);
  Y.applyUpdate(doc, update, origin);
  return Y.encodeStateVectorFromUpdate(update);
}

/** Where a phone's sync stands, as the checks below read it. */
type SyncState = {
  /** What the server holds, as a Yjs state vector, once it has answered. */
  readonly serverHas: Readonly<Uint8Array> | null;
  /**
   * Whether this phone may hold an edit that no push has carried. A document that holds anything
   * when syncing starts may: it was restored from the phone, with edits made offline, and a
   * deletion among them shows in no state vector.
   */
  readonly unsent: boolean;
  /** Whether the server refused the last push, and no edit has been made since. */
  readonly refused: boolean;
  /** How many pushes have failed since one was last taken. A refused push leaves the count. */
  readonly failures: number;
  readonly pushing: boolean;
  readonly stopped: boolean;
};

/** Whether a push may start: none is under way, and there's something to send that may be taken. */
function mayPush(state: SyncState): boolean {
  return !state.pushing && !state.stopped && !state.refused && state.unsent;
}

function isIdle(state: SyncState): boolean {
  return !state.unsent && !state.pushing;
}

/** How a push ended: with the server's answer, or with the error the call failed on. */
type PushEnd = PushAnswer | { readonly kind: 'failed'; readonly error: unknown };

async function ended(push: Promise<PushAnswer>): Promise<PushEnd> {
  try {
    return await push;
  } catch (error) {
    return { kind: 'failed', error };
  }
}

/** The one sync's own state, which only it writes. The checks above read it as `SyncState`. */
// oxlint-disable-next-line readonly/types -- the sync's own state changes as it runs; what reads it takes the readonly `SyncState`.
type Sync = { -readonly [Key in keyof SyncState]: SyncState[Key] };

/** What follows a push that ended: another at once, another after a wait, or none. */
type Next = 'push' | 'wait' | 'rest';

/** Takes into `state` how a push ended, and says what follows. Nothing follows once stopped. */
function settle(state: Sync, end: PushEnd): Next {
  state.pushing = false;
  if (end.kind === 'taken') {
    state.failures = 0;
    return 'push';
  }
  // An edit made during the push hasn't been sent, so the next push differs from this one.
  const editedSince = state.unsent;
  state.unsent = true;
  if (state.stopped) return 'rest';
  if (end.kind === 'failed') return 'wait';
  state.refused = !editedSince;
  return editedSince ? 'push' : 'rest';
}

/** What a sync tells whoever opened it. */
type SyncEvents = {
  readonly serverDoc: () => void;
  readonly refused: (reason: unknown) => void;
  readonly failed: (error: unknown) => void;
};

/** Tells whoever opened the sync of a push that didn't go, unless the sync has stopped. */
function report(state: SyncState, on: SyncEvents, end: PushEnd): void {
  if (state.stopped) return;
  if (end.kind === 'refused') on.refused(end.reason);
  if (end.kind === 'failed') on.failed(end.error);
}

/** How long a push waits to go again, after `failures` before it since one was last taken. */
function retryWait(config: SyncRoomDocConfig, failures: number): number {
  return config.retryAfterMs[failures] ?? config.thenEveryMs;
}

/**
 * Starts syncing `doc` with `deps.server`. It calls `on.serverDoc` each time the server's document
 * is in `doc`.
 * - A push the server refuses is reported to `on.refused`, and waits for this phone's next edit to
 *   go again, with that edit: sending it again unchanged would only be refused again.
 * - A push that fails is reported to `on.failed`, and goes again after a wait from `config`, which
 *   `deps.scheduler` times, or sooner with this phone's next edit or the server's next document.
 *   It goes again for as long as the room is open: giving up would leave an edit on one phone that
 *   no other phone sees. A taken push starts the waits over.
 *
 * It throws a RangeError, before it watches or listens, for a wait in `config` no timer keeps.
 */
export function syncRoomDoc(
  doc: Y.Doc,
  config: SyncRoomDocConfig,
  deps: SyncRoomDocDeps,
  on: SyncEvents,
): RoomDocSync {
  // Checked first, so a wait no timer keeps fails here, and not once a push has failed.
  for (const wait of [...config.retryAfterMs, config.thenEveryMs]) timerDelay(wait);
  const { server, scheduler } = deps;
  // What marks an update in `doc` as the server's, so it isn't sent back.
  const fromServer = Symbol('from the server');
  const listeners = new Set<() => void>();
  const state: Sync = {
    serverHas: null,
    // An empty document's state vector is one byte.
    unsent: Y.encodeStateVector(doc).byteLength > 1,
    refused: false,
    failures: 0,
    pushing: false,
    stopped: false,
  };
  // Cancels the wait before a failed push goes again, while one is waiting.
  const retry = { cancel: () => {} };

  function changed(): void {
    if (state.stopped) return;
    for (const listener of listeners) listener();
  }

  function retryLater(): void {
    retry.cancel = scheduler.after(retryWait(config, state.failures), () => void push());
    state.failures += 1;
  }

  /** Sends what the server lacks, one push at a time, and again if an edit was made meanwhile. */
  async function push(): Promise<void> {
    if (state.serverHas === null || !mayPush(state)) return;
    retry.cancel();
    state.pushing = true;
    state.unsent = false;
    const end = await ended(server.push(Y.encodeStateAsUpdate(doc, state.serverHas)));
    const next = settle(state, end);
    report(state, on, end);
    if (next === 'wait') retryLater();
    changed();
    if (next === 'push') await push();
  }

  function onUpdate(_update: Readonly<Uint8Array>, origin: unknown): void {
    if (origin === fromServer) return;
    state.unsent = true;
    state.refused = false;
    void push();
    changed();
  }
  doc.on('update', onUpdate);

  const unwatch = server.watch((bytes) => {
    state.serverHas = taken(doc, bytes, fromServer);
    on.serverDoc();
    void push();
  });

  return {
    idle: () => isIdle(state),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      if (state.stopped) return;
      state.stopped = true;
      doc.off('update', onUpdate);
      unwatch();
      retry.cancel();
    },
  };
}
