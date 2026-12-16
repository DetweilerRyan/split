import { useEffect, useRef, useState } from 'react';

import type { Scheduler } from '@/utils/scheduler';

/**
 * The room's toast message, `''` while there is none; the function that shows one; and the
 * functions that pause its clearing while it's hovered and resume it with the time left. The
 * clearing is timed by `scheduler`, and a toast stays up for `toastMs` milliseconds while nobody
 * holds it by hovering.
 */
export function useToast(scheduler: Scheduler, toastMs: number) {
  const [message, setMessage] = useState('');
  // SPIKE (#442): whether a tap on the toast dismisses it. For its first `TOAST_PASSES_MS`, taps
  // pass through it to what's underneath; a new message starts that again (#441, rule 6).
  const [takesTaps, setTakesTaps] = useState(false);
  const cancelTaps = useRef<(() => void) | undefined>(undefined);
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
      cancelTaps.current?.();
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
    setTakesTaps(false);
    cancelTaps.current?.();
    cancelTaps.current = scheduler.after(TOAST_PASSES_MS, () => setTakesTaps(true));
    // While paused there's no timer to replace: the new message waits, with its full time left.
    if (paused.current) {
      left.current = toastMs;
      return;
    }
    left.current = undefined;
    clearIn(toastMs);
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

  /** Clears the message at once, as a tap on the toast does once it takes taps. */
  function dismiss() {
    cancel.current?.();
    cancel.current = undefined;
    left.current = undefined;
    setMessage('');
  }

  return { message, showToast, pause, resume, takesTaps, dismiss } as const;
}

/** How long a new toast lets taps through to what's underneath (#441, rule 6). */
export const TOAST_PASSES_MS = 500;
