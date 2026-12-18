import { z } from 'zod';

import { parseJson } from '@/utils/parseJson';
import type { Scheduler } from '@/utils/scheduler';

import type { RoomTokenAnswer } from './roomToken';

/** The app's route that issues room passes. */
export const ROOM_PASS_PATH = '/api/room-pass';

/** How long to wait before asking again after a failure. The wait doubles each time, up to a limit. */
const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 30_000;
/** How long one request for a pass may take. A request on a dead network can hang for minutes. */
const ASK_FOR_MS = 10_000;
/** How far a wait may pass what it's set to, so phones cut off together don't all ask at once. */
const SPREAD = 0.2;
/** How long before its end a pass counts as expired, so it doesn't end on its way to the server. */
const SPARE_MS = 3_000;

const claimsSchema = z.object({ iat: z.number(), exp: z.number() });

/** How long `pass` lasts from when it's issued, or null when it doesn't say. */
function lifetimeOf(pass: string): number | null {
  const encoded = /^[\w-]+\.([\w-]+)\./.exec(pass)?.[1];
  // No base64 text has a length one past a multiple of 4, and `atob` throws on one.
  if (encoded === undefined || encoded.length % 4 === 1) return null;
  const claims = claimsSchema.safeParse(
    parseJson(atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))),
  ).data;
  return claims === undefined ? null : (claims.exp - claims.iat) * 1000;
}

export type RoomPassDeps = {
  /**
   * Asks for a pass once, such as with `requestRoomToken` at `ROOM_PASS_PATH`. Send `last`, the
   * phone's last pass, in the header `LAST_PASS_HEADER` of roomPass.ts, so a browser that keeps no
   * cookies keeps its id. Give the request `signal`, which ends one that isn't answered in time.
   */
  readonly askForPass: (ask: {
    readonly last: string | null;
    readonly signal: Readonly<AbortSignal>;
  }) => Promise<RoomTokenAnswer>;
  /** What ends a request, such as `new AbortController()`. */
  readonly newAbort: () => Pick<AbortController, 'signal' | 'abort'>;
  readonly scheduler: Pick<Scheduler, 'after'>;
  /**
   * The phone's clock, in milliseconds. It must count while the phone sleeps, as `performance.now`
   * may not. It needn't be right: only how far it moves is read.
   */
  readonly clock: () => number;
  /** A random number from 0 up to 1, such as `Math.random` gives. */
  readonly random: () => number;
  /** Told each time asking fails. */
  readonly onError: (error: unknown) => void;
};

function nothing(): void {
  // No request is being made, or no wait begun, so there's none to end.
}

/**
 * One request for a pass, which is ended, and fails, if it isn't answered in time, or when `end` is
 * called. A request left to hang would hold a connection the browser has few of.
 */
function oneRequest(
  { askForPass, newAbort, scheduler }: Pick<RoomPassDeps, 'askForPass' | 'newAbort' | 'scheduler'>,
  last: string | null,
) {
  const { promise: ended, reject } = Promise.withResolvers<never>();
  const abort = newAbort();
  function end(why: string) {
    abort.abort();
    reject(new Error(why));
  }
  const cancel = scheduler.after(ASK_FOR_MS, () => {
    end(`The room's pass wasn't given within ${String(ASK_FOR_MS / 1000)} s.`);
  });
  return {
    end,
    answer: Promise.race([askForPass({ last, signal: abort.signal }), ended]).finally(cancel),
  };
}

/**
 * Gets the pass Convex's client asks for, with `next`. It asks until it gets one, since the client
 * gives up for good on null, and hangs if `next` fails, while a phone may be offline for hours.
 * `next` gives null only when the route refuses for good. `stop` ends the asking.
 */
export function roomPassKeeper({
  askForPass,
  newAbort,
  scheduler,
  clock,
  random,
  onError,
}: RoomPassDeps) {
  let asking: Promise<string | null> | null = null;
  let stopped = false;
  let waitMs = FIRST_WAIT_MS;
  let endWait: () => void = nothing;
  // Before the first pass there's none to connect with, as after one has run out.
  let expiresAt = -Infinity;
  let latest: string | null = null;
  /** Ends the request being made, if one is. */
  let endAsk: () => void = nothing;

  function wait(ms: number) {
    return new Promise<void>((resolve) => {
      waitMs = Math.min(ms * 2, LONGEST_WAIT_MS);
      const cancel = scheduler.after(Math.round(ms * (1 + SPREAD * random())), resolve);
      endWait = () => {
        cancel();
        resolve();
      };
    });
  }

  /** Whether `stop` was called, which may be while a request waited. */
  function hasStopped(): boolean {
    return stopped;
  }

  function askOnce(): Promise<RoomTokenAnswer> {
    const request = oneRequest({ askForPass, newAbort, scheduler }, latest);
    endAsk = () => request.end('The room was closed while it asked for a pass.');
    return request.answer.finally(() => {
      endAsk = nothing;
    });
  }

  async function ask(): Promise<string | null> {
    waitMs = FIRST_WAIT_MS;
    while (!stopped) {
      try {
        const askedAt = clock();
        const answer = await askOnce();
        if (answer.status === 'issued') {
          expiresAt = askedAt + (lifetimeOf(answer.token) ?? Infinity) - SPARE_MS;
          latest = answer.token;
          return answer.token;
        }
        onError(new Error(`The room's pass was refused: ${JSON.stringify(answer.reason)}.`));
        return null;
      } catch (error) {
        // A request ended by `stop` is no failure.
        if (!hasStopped()) onError(error);
      }
      // Stopped while it asked: there's no wait to end, so none is begun.
      if (!hasStopped()) await wait(waitMs);
    }
    return null;
  }

  return {
    /** A new pass. Calls made while one is being asked for share it. */
    next(): Promise<string | null> {
      asking ??= ask().finally(() => {
        asking = null;
      });
      return asking;
    },
    /** The last pass it got, or null before the first. */
    latest: () => latest,
    /** Whether there's no pass to connect with: none yet, or one that ran out as the phone slept. */
    hasExpired: () => clock() >= expiresAt,
    /** Whether it has no pass to connect with, and is asking for one. */
    isWaiting: () => asking !== null && clock() >= expiresAt,
    /** Asks again now if it's waiting to, and soon after if that fails, such as once back online. */
    hurry() {
      waitMs = FIRST_WAIT_MS;
      endWait();
    },
    stop() {
      stopped = true;
      endWait();
      endAsk();
    },
  };
}
