import { useEffect, useRef, useState } from 'react';

/** How long the room's toast stays up, in milliseconds, while nobody holds it by hovering. */
export const TOAST_MS = 5000;

/**
 * The room's toast message, `''` while there is none; the function that shows one; and the
 * functions that pause its clearing while it's hovered and resume it with the time left.
 */
export function useToast() {
  const [message, setMessage] = useState('');
  // The pending clear and when it's due, on the page's monotonic clock; whether it's paused; and,
  // while paused, the time left.
  const timer = useRef<number | undefined>(undefined);
  const dueAt = useRef(0);
  const paused = useRef(false);
  const left = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      timer.current = undefined;
    },
    [],
  );

  function clearIn(ms: number) {
    window.clearTimeout(timer.current);
    dueAt.current = performance.now() + ms;
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setMessage('');
    }, ms);
  }

  function showToast(text: string) {
    setMessage(text);
    // While paused there's no timer to replace: the new message waits, with its full time left.
    if (paused.current) {
      left.current = TOAST_MS;
      return;
    }
    left.current = 0;
    clearIn(TOAST_MS);
  }

  function pause() {
    paused.current = true;
    if (timer.current === undefined) return;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    left.current = Math.max(0, dueAt.current - performance.now());
  }

  function resume() {
    paused.current = false;
    if (timer.current !== undefined || left.current === 0) return;
    clearIn(left.current);
    left.current = 0;
  }

  return { message, showToast, pause, resume } as const;
}
