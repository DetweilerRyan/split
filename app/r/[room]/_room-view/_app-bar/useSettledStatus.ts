import { useEffect, useState } from 'react';
import type { Scheduler } from '../scheduler';

/**
 * How long, in milliseconds, the room's status must stay the same before a screen reader hears it.
 * Long enough that a face that leaves and comes back, or a connection that drops for a moment, says
 * nothing; short enough that a lasting change is heard while it's still news.
 */
export const STATUS_SETTLES_MS = 2000;

/**
 * The status to announce: `status` once it has stayed the same for `STATUS_SETTLES_MS`, timed by
 * `scheduler`. It starts as the status it's first given, which is on the page from the start, so a
 * screen reader doesn't read it out. Each change restarts the wait, and a change back to what was
 * last announced cancels it, so only a status that lasts is announced, and only once.
 */
export function useSettledStatus(status: string, scheduler: Scheduler) {
  const [settled, setSettled] = useState(status);
  useEffect(() => {
    if (status === settled) return undefined;
    return scheduler.after(STATUS_SETTLES_MS, () => setSettled(status));
  }, [status, settled, scheduler]);
  return settled;
}
