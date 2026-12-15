import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import { noWait } from './motion.ts';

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
