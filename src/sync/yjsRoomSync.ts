import * as Y from 'yjs';

import type { Scheduler } from '@/utils/scheduler';

import type { RoomServer, RoomVersion } from './convexRoomServer';

// Keeps a room's Yjs document in step with the server's copy of it: it fetches what the document
// lacks whenever the server's copy changes, and sends what the server lacks whenever the document
// does. It sends and fetches whole differences, never single edits, so a request that's lost is
// made good by the next.

/** How long to wait before trying again after the server refuses, in milliseconds. It doubles. */
const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 30_000;

export type RoomSyncDeps = {
  readonly server: RoomServer;
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Told each time the server refuses or can't be asked. The sync tries again by itself. */
  readonly onError: (error: unknown) => void;
};

export type RoomSync = {
  /**
   * Calls `done` once the document has everything the server had when it was last asked, at once
   * if it has, and at most once. Returns a function that stops waiting.
   */
  readonly whenFetched: (done: () => void) => () => void;
  /**
   * Calls `done` once the server has every edit made to the document here, at once if it has, and
   * at most once. Returns a function that stops waiting.
   */
  readonly whenIdle: (done: () => void) => () => void;
  /** Stops syncing, for good. */
  readonly stop: () => void;
};

/** Listeners called once, when what they wait for is so. */
function waiters(isSo: () => boolean) {
  const waiting = new Set<() => void>();
  return {
    add(done: () => void): () => void {
      if (isSo()) {
        done();
        return () => undefined;
      }
      waiting.add(done);
      return () => waiting.delete(done);
    },
    check() {
      if (!isSo()) return;
      const ready = [...waiting];
      waiting.clear();
      for (const done of ready) done();
    },
  };
}

/** Whether nothing was ever written to `doc`: its state vector then names no client. */
export function isEmptyDoc(doc: Y.Doc): boolean {
  return Y.encodeStateVector(doc).byteLength <= 1;
}

/** Waits that double from `FIRST_RETRY_MS` to `LONGEST_RETRY_MS`, until reset. */
function backoff(scheduler: RoomSyncDeps['scheduler']) {
  let waitMs = FIRST_RETRY_MS;
  let cancelWait: (() => void) | null = null;
  return {
    reset() {
      waitMs = FIRST_RETRY_MS;
    },
    cancel() {
      cancelWait?.();
      cancelWait = null;
    },
    /** Calls `done` after the wait that's due, and makes the next one longer. */
    wait(done: () => void) {
      cancelWait = scheduler.after(waitMs, done);
      waitMs = Math.min(waitMs * 2, LONGEST_RETRY_MS);
    },
  };
}

type WorkerDeps = Pick<RoomSyncDeps, 'scheduler' | 'onError'> & {
  /** Called each time a run ends, whether it finished or failed. */
  readonly onRest: () => void;
};

/**
 * Does `step` again and again until it gives false, one run at a time. Asked to run while it's
 * running, it goes round once more, since the last step may have looked before the news. When a
 * step fails it tells `onError`, and runs again after a wait.
 */
function worker(step: () => Promise<boolean>, { scheduler, onError, onRest }: WorkerDeps) {
  const retry = backoff(scheduler);
  let running = false;
  let again = false;
  let stopped = false;

  async function run(): Promise<void> {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    retry.cancel();
    try {
      do {
        again = false;
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- `stop` may be called while a step waits.
        while (!stopped && (await step())) retry.reset();
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- `run` may be called while a step waits.
      } while (again && !stopped);
    } catch (error) {
      onError(error);
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- as above.
      if (!stopped) retry.wait(() => void run());
    } finally {
      running = false;
    }
    onRest();
  }

  return {
    run: () => void run(),
    isRunning: () => running,
    isStopped: () => stopped,
    stop() {
      stopped = true;
      retry.cancel();
    },
  };
}

/**
 * Syncs `doc` with the server's copy of its room until stopped. A document restored with edits in
 * it may hold some the server never got, so it sends once whatever the server lacks.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which this writes what it fetches to.
export function syncRoomDoc(doc: Y.Doc, { server, scheduler, onError }: RoomSyncDeps): RoomSync {
  /** What marks an update as the server's, so it isn't sent back. */
  const fromServer = {};
  /** The server's version as last heard, or null before it has said. */
  let heard: RoomVersion | null = null;
  /** The `rev` the document last fetched at, or null before it has. */
  let fetchedRev: number | null = null;
  /** Whether the document may hold an edit the server lacks. */
  let unsent = !isEmptyDoc(doc);

  /** Fetches what the document lacks of the server's copy at `version`. */
  async function fetch(version: RoomVersion): Promise<void> {
    const update = await server.missing(Y.encodeStateVector(doc));
    if (work.isStopped()) return;
    Y.applyUpdate(doc, update, fromServer);
    fetchedRev = version.rev;
    fetched.check();
  }

  /** Sends what the server's copy at `version` lacks of the document. */
  async function send(version: RoomVersion): Promise<void> {
    unsent = false;
    try {
      await server.take(Y.encodeStateAsUpdate(doc, version.vector));
    } catch (error) {
      unsent = true;
      throw error;
    }
  }

  /**
   * One fetch or one send, whichever is due. Gives whether there was either. It reads `heard`
   * afresh each time, since the server may say more while a request waits.
   */
  async function step(): Promise<boolean> {
    if (heard === null) return false;
    if (heard.rev !== fetchedRev) await fetch(heard);
    else if (unsent) await send(heard);
    else return false;
    return true;
  }

  const fetched = waiters(() => fetchedRev !== null);
  const idle = waiters(() => fetchedRev !== null && !unsent && !work.isRunning());
  const work = worker(step, { scheduler, onError, onRest: () => idle.check() });

  function onUpdate(_update: Readonly<Uint8Array>, origin: unknown): void {
    if (origin === fromServer) return;
    unsent = true;
    work.run();
  }
  doc.on('update', onUpdate);
  const stopWatching = server.watchVersion((version) => {
    heard = version;
    work.run();
  }, onError);

  return {
    whenFetched: (done) => fetched.add(done),
    whenIdle: (done) => idle.add(done),
    stop() {
      work.stop();
      doc.off('update', onUpdate);
      stopWatching();
    },
  };
}
