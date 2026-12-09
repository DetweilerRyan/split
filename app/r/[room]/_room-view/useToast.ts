import { useEffect, useRef, useState } from 'react';
import type { Scheduler } from './scheduler';

/** How long the room's toast stays up, in milliseconds, while nobody holds it by hovering. */
export const TOAST_MS = 5000;

/**
 * The room's toast message, `''` while there is none; the function that shows one; and the
 * functions that pause its clearing while it's hovered and resume it with the time left. The
 * clearing is timed by `scheduler`.
 */
export function useToast(scheduler: Scheduler) {
  const [message, setMessage] = useState('');
  // What cancels the pending clear, and when it's due, on the scheduler's monotonic clock; whether
  // it's paused; and, while paused, the time left, or `undefined` when there's no clear to resume.
  const cancel = useRef<(() => void) | undefined>(undefined);
  const dueAt = useRef(0);
  const paused = useRef(false);
  const left = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      cancel.current?.();
      cancel.current = undefined;
    },
    [],
  );

  function clearIn(ms: number) {
    cancel.current?.();
    dueAt.current = scheduler.now() + ms;
    cancel.current = scheduler.after(ms, () => {
      cancel.current = undefined;
      setMessage('');
    });
  }

  function showToast(text: string) {
    setMessage(text);
    // While paused there's no timer to replace: the new message waits, with its full time left.
    if (paused.current) {
      left.current = TOAST_MS;
      return;
    }
    left.current = undefined;
    clearIn(TOAST_MS);
  }

  function pause() {
    paused.current = true;
    if (cancel.current === undefined) return;
    cancel.current();
    cancel.current = undefined;
    // A monotonic clock, such as performance.now(), reads fractions, and a timer takes only a
    // whole number that isn't negative: round up, so the toast never clears early. A toast paused
    // as it falls due, before its timer ran, has 0 left, and clears as soon as it's resumed (#309).
    left.current = Math.max(0, Math.ceil(dueAt.current - scheduler.now()));
  }

  function resume() {
    paused.current = false;
    if (cancel.current !== undefined || left.current === undefined) return;
    clearIn(left.current);
    left.current = undefined;
  }

  return { message, showToast, pause, resume } as const;
}
