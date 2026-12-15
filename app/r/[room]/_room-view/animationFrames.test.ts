import { describe, expect, it, vi } from 'vitest';

import { type AnimationFrames, inTheFrame } from './animationFrames';

/** Frames that wait until `next` runs them, in the order they were asked for. */
function framesByHand() {
  const waiting = new Map<number, FrameRequestCallback>();
  let made = 0;
  const frames: AnimationFrames = {
    requestAnimationFrame(callback) {
      waiting.set(++made, callback);
      return made;
    },
    cancelAnimationFrame(id) {
      waiting.delete(id);
    },
  };
  return {
    frames,
    next: () => {
      const due = [...waiting.values()];
      waiting.clear();
      due.forEach((callback) => callback(0));
    },
  };
}

describe('inTheFrame', () => {
  it('runs once in the next frame, however often it is asked before then', () => {
    const { frames, next } = framesByHand();
    const run = vi.fn();
    const closing = inTheFrame(frames, run);

    closing.ask();
    closing.ask();
    next();

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs again when asked after its frame has run', () => {
    const { frames, next } = framesByHand();
    const run = vi.fn();
    const closing = inTheFrame(frames, run);
    closing.ask();
    next();

    closing.ask();
    next();

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('runs nothing once cancelled, and runs when asked again', () => {
    const { frames, next } = framesByHand();
    const run = vi.fn();
    const closing = inTheFrame(frames, run);
    closing.ask();
    closing.cancel();
    next();
    expect(run).not.toHaveBeenCalled();

    closing.ask();
    next();

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs each time it is asked, with frames that run at once', () => {
    let made = 0;
    const atOnce: AnimationFrames = {
      requestAnimationFrame(callback) {
        callback(0);
        return ++made;
      },
      cancelAnimationFrame: () => {},
    };
    const run = vi.fn();
    const closing = inTheFrame(atOnce, run);

    closing.ask();
    closing.ask();

    expect(run).toHaveBeenCalledTimes(2);
  });
});
