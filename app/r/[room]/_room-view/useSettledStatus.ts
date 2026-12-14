import { useEffect, useState } from 'react';

/**
 * The status to announce: `status` once it has stayed the same for `settlesMs` milliseconds, timed
 * by `scheduler`. It starts as the status it's first given, which is on the page from the start, so a
 * screen reader doesn't read it out. Each change restarts the wait, and a change back to what was
 * last announced cancels it, so only a status that lasts is announced, and only once.
 */
export function useSettledStatus(
  status: string,
  scheduler: {
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  },
  settlesMs: number,
) {
  const [settled, setSettled] = useState(status);
  useEffect(() => {
    if (status === settled) return undefined;
    return scheduler.after(settlesMs, () => setSettled(status));
  }, [status, settled, scheduler, settlesMs]);
  return settled;
}
