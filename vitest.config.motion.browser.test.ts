// Checks vitest.config.ts by its effect, not its text. This file runs inside the `motion` project,
// in each browser that project starts, so it asserts what that browser was given.

import { describe, expect, it } from 'vitest';

describe('vitest.config.ts', () => {
  // Only the motion project plays motion (#438): a motion test checks what a person who hasn't
  // asked for reduced motion gets.
  it('runs the motion project with no preference for reduced motion', () => {
    expect(window.matchMedia('(prefers-reduced-motion: no-preference)').matches).toBe(true);
  });
});
