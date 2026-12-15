import type { AnimationFrames } from './animationFrames';

/**
 * Animation frames that never come, for a story, which names no global: nothing it shows waits
 * for a frame, since a list measures in one only as the page scrolls.
 */
export function fakeAnimationFrames(): AnimationFrames {
  let made = 0;
  return {
    requestAnimationFrame: () => ++made,
    cancelAnimationFrame: () => {},
  };
}
