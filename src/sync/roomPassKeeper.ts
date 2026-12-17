import type { Scheduler } from '@/utils/scheduler';

import type { RoomTokenAnswer } from './roomToken';

/** The app's route that issues room passes. */
export const ROOM_PASS_PATH = '/api/room-pass';

/** How long to wait before asking again after a failure. The wait doubles each time, up to a limit. */
const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 30_000;

export type RoomPassDeps = {
  /** Asks for a pass once, such as with `requestRoomToken` at `ROOM_PASS_PATH`. */
  readonly askForPass: () => Promise<RoomTokenAnswer>;
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Told each time asking fails. */
  readonly onError: (error: unknown) => void;
};

/**
 * Gets the pass Convex's client asks for, with `next`. It asks until it gets one, since the client
 * gives up for good on null, and hangs if `next` fails, while a phone may be offline for hours.
 * `next` gives null only when the route refuses for good. `stop` ends the asking.
 */
export function roomPassKeeper({ askForPass, scheduler, onError }: RoomPassDeps) {
  let asking: Promise<string | null> | null = null;
  let stopped = false;

  function wait(ms: number) {
    return new Promise<void>((resolve) => {
      scheduler.after(ms, resolve);
    });
  }

  async function ask(): Promise<string | null> {
    for (let ms = FIRST_WAIT_MS; !stopped; ms = Math.min(ms * 2, LONGEST_WAIT_MS)) {
      try {
        const answer = await askForPass();
        if (answer.status === 'issued') return answer.token;
        onError(new Error(`The room's pass was refused: ${JSON.stringify(answer.reason)}.`));
        return null;
      } catch (error) {
        onError(error);
      }
      await wait(ms);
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
    stop() {
      stopped = true;
    },
  };
}
