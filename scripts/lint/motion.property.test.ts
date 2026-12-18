import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import { noRealTime, noWait } from './motion.ts';

// Random motion test files from a small grammar that knows what it writes: which lines the rule
// must report, and why. A line waits in a way the testing documents allow, builds a wait from a
// timer, a frame, a promise or `vi.waitUntil`, or only looks like one: another object's method, a key, a local that
// shadows the global, a type, a string. The code is only parsed.

// RuleTester reports through the test runner it's given. Run its cases in place, so a failing
// case throws inside the property and fast-check can shrink it.
function inPlace(_text: string, fn: () => void) {
  fn();
}
RuleTester.describe = inPlace;
RuleTester.it = inPlace;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** What the rule must report on a line, in the order it stands there. */
type Verdict = readonly ('timer' | 'promise' | 'waitUntil')[];

/** A line of code, written for its place in the file, and its verdict. */
type Line = { readonly code: (index: number) => string; readonly verdict: Verdict };

/** A line of `code`, with each `$i` in it replaced by its index, so its names are its own. */
function line(code: string, verdict: Verdict = []): Line {
  return { code: (index) => code.replaceAll('$i', String(index)), verdict };
}

/** The globals the rule counts as timers. */
const timer = fc.constantFrom(
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'requestIdleCallback',
);

/** Waits the testing documents allow. */
const allowed = fc.constantFrom(
  line('await expect.element(row).toBeVisible();'),
  line('await expect.poll(() => document.activeViewTransition).toBeNull();'),
  line("await vi.waitFor(() => expect(circles()).toStrictEqual(['C']), { timeout: 100 });"),
  line('await Promise.all(document.getAnimations().map(({ finished }) => finished));'),
  line('await document.activeViewTransition?.finished;'),
  line('const played$i = animationsWithin(SETTLES_MS);'),
  line('const ended$i = scrollEnds();'),
  line('await scrollStarts();'),
  line('wait(149);'),
);

/** Waits built from a timer, a frame or a promise. */
const built = fc.oneof(
  timer.map((name) => line(`${name}(look, 16);`, ['timer'])),
  timer.map((name) => line(`const sleep$i = ${name};`, ['timer'])),
  timer.map((name) => line(`window.${name}(look, 16);`, ['timer'])),
  timer.map((name) => line(`globalThis['${name}'](look, 16);`, ['timer'])),
  timer.map((name) => line(`await new Promise(${name});`, ['promise', 'timer'])),
  timer.map((name) =>
    line(`await new Promise((resolve) => self.${name}(resolve));`, ['promise', 'timer']),
  ),
  fc.constant(
    line("await new Promise((resolve) => document.addEventListener('scroll', resolve));", [
      'promise',
    ]),
  ),
  fc.constant(line('const waiting$i = Promise.withResolvers();', ['promise'])),
  fc.constant(line('await vi.waitUntil(() => ready());', ['waitUntil'])),
);

/** Lines that only look like a built wait, which aren't the globals. */
const lookalike = fc.oneof(
  timer.map((name) => line(`scheduler.${name}(look, 16);`)),
  timer.map((name) => line(`const keys$i = { ${name}: 1 };`)),
  timer.map((name) => line(`const text$i = '${name}(look)';`)),
  fc.constant(line('window[name](look);')),
  fc.constant(line('await helpers.waitUntil(() => ready());')),
  timer.map((name) =>
    line(`function local$i() { const ${name} = (f: () => void) => f(); ${name}(() => {}); }`),
  ),
  fc.constant(
    line(
      'function own$i() { class Promise { constructor(f: () => void) { f(); } } new Promise(() => {}); }',
    ),
  ),
  fc.constant(line('function played$i(): Promise<number> { return Promise.resolve(1); }')),
  fc.constant(line('// await new Promise((resolve) => setTimeout(resolve, 600));')),
);

/** A motion test file, and the problems the rule must report in it, in source order. */
const testFile = fc
  .array(fc.oneof(allowed, built, lookalike), { minLength: 1, maxLength: 8 })
  .map((lines) => ({
    code: lines.map((each, index) => each.code(index)).join('\n'),
    errors: lines.flatMap((each, index) =>
      each.verdict.map((messageId) => ({ messageId, line: index + 1 })),
    ),
  }));

describe('motion/no-wait', () => {
  it('reports exactly the waits built from a timer, a frame or a promise, wherever they stand', () => {
    fc.assert(
      fc.property(testFile, ({ code, errors }) => {
        tester.run(
          'no-wait',
          noWait,
          errors.length === 0
            ? { valid: [code], invalid: [] }
            : { valid: [], invalid: [{ code, errors }] },
        );
      }),
    );
  });
});

/** What `motion/no-real-time` must report on a line, in the order it stands there. */
type RealTimeVerdict = readonly (
  | 'timer'
  | 'frames'
  | 'helper'
  | 'event'
  | 'motion'
  | 'animation'
  | 'interval'
)[];

/** A line of a browser test, written for its place in the file, and its verdict. */
type RealTimeLine = {
  readonly code: (index: number) => string;
  readonly verdict: RealTimeVerdict;
};

/** A line of `code`, with each `$i` in it replaced by its index, so its names are its own. */
function realTimeLine(code: string, verdict: RealTimeVerdict = []): RealTimeLine {
  return { code: (index) => code.replaceAll('$i', String(index)), verdict };
}

/** The globals `motion/no-real-time` counts as timers. */
const clockTimer = fc.constantFrom('setTimeout', 'setInterval', 'requestIdleCallback');

/** Waits a browser test may make: a retry at its own pace, a fake clock, a frame, a fake's answer. */
const simulated = fc.constantFrom(
  realTimeLine('await expect.element(row).toBeVisible();'),
  realTimeLine('await expect.poll(() => calls(), { timeout: 2000 }).toBe(1);'),
  realTimeLine('clock.advance(500);'),
  realTimeLine('await settled();'),
  realTimeLine('await new Promise(requestAnimationFrame);'),
  realTimeLine('const answer$i = Promise.withResolvers<number>();'),
  realTimeLine("dialog.addEventListener('close', done);"),
  realTimeLine("import { CallerOfSheet as Caller$i } from './Sheet.testing';"),
  realTimeLine("import { sheetRises as rises$i } from './Sheet.testing';"),
  realTimeLine("import { settled as s$i } from '../usePeopleInPlace.testing';"),
);

/** Waits on real time or real motion. */
const real = fc.oneof(
  clockTimer.map((name) => realTimeLine(`${name}(look, 16);`, ['timer'])),
  clockTimer.map((name) => realTimeLine(`window.${name}(look, 16);`, ['timer'])),
  fc.constant(realTimeLine("import { createScheduler as real$i } from './scheduler';", ['helper'])),
  fc
    .constantFrom('animationend', 'transitionend', 'animationstart', 'transitionrun')
    .map((name) => realTimeLine(`row.addEventListener('${name}', done);`, ['event'])),
  fc
    .constantFrom('document.getAnimations()', 'document.activeViewTransition')
    .map((name) => realTimeLine(`await ${name};`, ['animation'])),
  fc.constant(realTimeLine('row.animate(keyframes, 300).finished;', ['animation'])),
  fc.constant(realTimeLine('await commands.emulateReducedMotion(false);', ['motion'])),
  fc.constant(
    realTimeLine('for (const f$i of frames) await new Promise(requestAnimationFrame);', ['frames']),
  ),
  fc.constant(realTimeLine('function look$i() { requestAnimationFrame(look$i); }', ['frames'])),
  fc.constant(
    realTimeLine('function look$i() { requestAnimationFrame(() => look$i()); }', ['frames']),
  ),
  fc.constant(
    realTimeLine(
      'async function again$i(n) { await new Promise(requestAnimationFrame); if (n) return again$i(n - 1); }',
      ['frames'],
    ),
  ),
  fc.constant(realTimeLine('row.addEventListener(`animationend`, done);', ['event'])),
  fc.constant(
    realTimeLine("import * as clock$i from './scheduler'; clock$i.createScheduler(window);", [
      'helper',
    ]),
  ),
  fc.constant(
    realTimeLine('await expect.poll(() => still(), { interval: 200 }).toBe(true);', ['interval']),
  ),
);

/** Lines that only look like a wait on real time. */
const realLookalike = fc.oneof(
  clockTimer.map((name) => realTimeLine(`clock.${name}(look, 16);`)),
  clockTimer.map((name) => realTimeLine(`const keys$i = { ${name}: 1 };`)),
  clockTimer.map((name) =>
    realTimeLine(
      `function local$i() { const ${name} = (f: () => void) => f(); ${name}(() => {}); }`,
    ),
  ),
  fc.constant(realTimeLine("const text$i = 'animationend';")),
  fc.constant(realTimeLine('expect(document.getAnimations()).toStrictEqual([]);')),
  fc.constant(realTimeLine('await expect(document.getAnimations()).toStrictEqual([]);')),
  fc.constant(realTimeLine('expect(row$i.onanimationend).toBeNull();')),
  fc.constant(realTimeLine('for (const row$i of rows) draw(row$i);')),
  fc.constant(realTimeLine('const every$i = { interval: 200 };')),
  fc.constant(realTimeLine("import { framesOf as f$i } from './animationFrames.testing';")),
  fc.constant(realTimeLine('function draw$i() { requestAnimationFrame(paint); }')),
  fc.constant(realTimeLine('function walk$i(n) { if (n) walk$i(n - 1); }')),
  fc.constant(realTimeLine("import { fakeScheduler as fake$i } from './scheduler.testing';")),
);

/** A browser test file, and the problems the rule must report in it, in source order. */
const browserTestFile = fc
  .array(fc.oneof(simulated, real, realLookalike), { minLength: 1, maxLength: 8 })
  .map((lines) => ({
    code: lines.map((each, index) => each.code(index)).join('\n'),
    errors: lines.flatMap((each, index) =>
      each.verdict.map((messageId) => ({ messageId, line: index + 1 })),
    ),
  }));

describe('motion/no-real-time', () => {
  it('reports exactly the waits on real time or real motion, wherever they stand', () => {
    fc.assert(
      fc.property(browserTestFile, ({ code, errors }) => {
        tester.run(
          'no-real-time',
          noRealTime,
          errors.length === 0
            ? { valid: [code], invalid: [] }
            : { valid: [], invalid: [{ code, errors }] },
        );
      }),
    );
  });
});
