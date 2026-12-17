import type { Scheduler } from '@/utils/scheduler';

/** How long an answer may take before the connection counts as dead. It doubles while none comes. */
const FIRST_WAIT_MS = 3_000;
const LONGEST_WAIT_MS = 30_000;

export type SilenceDeps = {
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Called each time the server has answered nothing for too long. */
  readonly onSilence: () => void;
};

/**
 * Notices a connection that has gone dead without saying so, as when a phone moves from Wi-Fi to
 * mobile data. Give it each request sent: it calls `onSilence` when none is answered in time.
 */
export function silenceWatch({ scheduler, onSilence }: SilenceDeps) {
  let waiting = 0;
  let waitMs = FIRST_WAIT_MS;
  let cancel: (() => void) | null = null;

  function start(): void {
    cancel = scheduler.after(waitMs, () => {
      waitMs = Math.min(waitMs * 2, LONGEST_WAIT_MS);
      onSilence();
      start();
    });
  }

  function heard(): void {
    waiting -= 1;
    waitMs = FIRST_WAIT_MS;
    cancel?.();
    cancel = null;
    if (waiting > 0) start();
  }

  return {
    /** `request`, watched until it settles. */
    during<T>(request: Promise<T>): Promise<T> {
      waiting += 1;
      if (cancel === null) start();
      return request.finally(heard);
    },
    /**
     * Waits only briefly again, such as once the phone has changed networks. Never call it for
     * something a person can repeat, such as a tap: each call starts the wait over.
     */
    hurry(): void {
      waitMs = FIRST_WAIT_MS;
      if (cancel === null) return;
      cancel();
      start();
    },
    stop(): void {
      cancel?.();
    },
  };
}
