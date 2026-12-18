// What a test reads of the animations a page plays, as the person sees them. Recording them over a
// window of real time, in `animationsWithin`, is a motion test's alone, so it's in
// animations.motion.testing.ts.

/**
 * An animation the page played: its keyframes' name, or for a CSS transition the property it
 * moves; how long it lasted, how it eased, and when the page first played it, on
 * `performance.now()`'s clock.
 */
export type Played = {
  readonly name: string;
  readonly duration: number;
  readonly easing: string;
  readonly at: number;
};
