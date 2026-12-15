/**
 * Runs a function in the page's next animation frame, and cancels one that's waiting: the room's
 * composition root passes its `window`.
 */
export type AnimationFrames = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>;

/**
 * Calls `run` in the next animation frame of `frames`, after the frame's `scroll` events and before
 * it's drawn, once however often `ask` is called before then. `cancel` stops a call that's waiting.
 */
export function inTheFrame(frames: AnimationFrames, run: () => void) {
  // Whether a frame is waiting, apart from its id, since a frame may run before its id comes back.
  let waiting = false;
  let frame = 0;
  return {
    ask() {
      if (waiting) return;
      waiting = true;
      frame = frames.requestAnimationFrame(() => {
        waiting = false;
        run();
      });
    },
    cancel() {
      if (waiting) frames.cancelAnimationFrame(frame);
      waiting = false;
    },
  };
}
