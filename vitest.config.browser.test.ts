// Checks vitest.config.ts by its effect, not its text. This file runs inside the `browser` project,
// in each browser that project starts, so it asserts what that browser was given.

import { describe, expect, it } from 'vitest';

import { PersonPage } from './app/r/[room]/_room-view/_people/PersonPage';

// The app is built with the React Compiler (next.config.ts), and memoization can change what a
// test sees, so the tests must run through it too. vitest.config.ts adds the compiler to
// plugin-react's Babel plugins; if that line goes, every other test still passes, without it.
describe('vitest.config.ts', () => {
  it('compiles components with the React Compiler, as the app build does', () => {
    // A compiled component starts by allocating its memo cache: `const $ = _c(<slots>)`.
    expect(String(PersonPage)).toMatch(/const \$ = _c\(\d+\)/);
  });

  // Only the motion project plays motion (#438): a browser test checks what a person who asks for
  // reduced motion gets, with nothing to wait for.
  it('runs the browser project under reduced motion', () => {
    expect(window.matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(true);
  });
});
