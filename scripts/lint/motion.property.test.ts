import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import { namedTiming, noRawTouch, noRealTime, noTightWindow, noWait } from './motion.ts';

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

/** Runs `rule` on `code`, which must report exactly `errors`. */
function reports(
  name: string,
  rule: typeof noWait,
  code: string,
  errors: readonly { readonly messageId: string; readonly line: number }[],
) {
  tester.run(
    name,
    rule,
    errors.length === 0
      ? { valid: [code], invalid: [] }
      : { valid: [], invalid: [{ code, errors: [...errors] }] },
  );
}

/** The commands that send a touch, and some that don't. */
const command = fc.oneof(
  fc
    .constantFrom('Input.dispatchTouchEvent', 'Input.synthesizeTapGesture')
    .map((name) => ({ name, touches: true })),
  fc
    .constantFrom('Input.dispatchMouseEvent', 'Input.dispatchKeyEvent', 'Page.getFrameTree')
    .map((name) => ({ name, touches: false })),
);

/** A line that sends a command, or only names it, and whether it sends a touch. */
const sending = fc
  .record({
    command,
    quote: fc.constantFrom("'", '"', '`'),
    way: fc.constantFrom(
      { before: 'await cdp().send(', after: ', options);', sends: true },
      { before: 'await session.send(', after: ');', sends: true },
      { before: "void session['send'](", after: ', options);', sends: true },
      { before: 'for (const x of xs) await cdp().send(', after: ', { x });', sends: true },
      { before: 'send(', after: ');', sends: false },
      { before: 'await cdp().send(named, ', after: ');', sends: false },
      { before: 'names.push(', after: ');', sends: false },
    ),
  })
  .map(({ command: { name, touches }, quote, way }) => ({
    code: `${way.before}${quote}${name}${quote}${way.after}`,
    touch: touches && way.sends,
  }));

describe('motion/no-raw-touch', () => {
  it('reports exactly the touches sent to the browser, however they’re written', () => {
    fc.assert(
      fc.property(fc.array(sending, { minLength: 1, maxLength: 8 }), (lines) => {
        reports(
          'no-raw-touch',
          noRawTouch,
          lines.map(({ code }) => code).join('\n'),
          lines.flatMap(({ touch }, index) =>
            touch ? [{ messageId: 'touch', line: index + 1 }] : [],
          ),
        );
      }),
    );
  });
});

/** A line of a test that records, and whether it awaits a round trip to the browser. */
const step = fc.oneof(
  fc
    .constantFrom(
      'await userEvent.click(row);',
      "await userEvent.keyboard('{Escape}');",
      'await cdp().send(command);',
      'await page.viewport(414, 896);',
      "await page.getByRole('button').click();",
      'for (const key of keys) await userEvent.keyboard(key);',
      'if (open) { await (userEvent.tab() as Promise<void>); }',
      "{ const button = page.getByRole('button'); const pay = button.first(); await pay.click(); }",
      '{ const { tab } = userEvent; await tab(); }',
      '{ const session = cdp(); const sent = session.send(command); await sent; }',
    )
    .map((code) => ({ code, roundTrip: true })),
  fc
    .constantFrom(
      'await show(next);',
      'clock.advance(149);',
      "await expect.element(page.getByRole('button')).toBeVisible();",
      'onTestFinished(async () => { await page.viewport(414, 896); });',
      'async function later() { await userEvent.click(row); }',
      '{ const page = long(); await page.scrollTo(200); }',
      'await person.userEvent.click(row);',
      "await page.getByText('Pay').findElement();",
      '{ let person = userEvent; person = fake; await person.tab(); }',
      "{ const button = page.getByText('Pay').element(); await button.animate(fade).finished; }",
      "{ const button = page.getByText('Pay'); await expect.element(button).toBeVisible(); }",
    )
    .map((code) => ({ code, roundTrip: false })),
);

/** Some lines, few enough that a file often has none of one kind. */
const steps = fc.array(step, { maxLength: 4 });

/** How the test keeps its window, and how it awaits it. */
const recorded = fc.record({
  start: fc.constantFrom(
    'const played = animationsWithin(600);',
    'const played = animationsWithin(SETTLES_MS, list);',
    'const played = animationsWithin(600).then(moves);',
  ),
  end: fc.constantFrom(
    'expect(await played).toStrictEqual([]);',
    'expect(moves(await played)).toHaveLength(1);',
    'const [[slide]] = await Promise.all([played]);',
  ),
});

/** Where the file imports what acts on the page from, which may be a module of its own. */
const browserModule = fc.constantFrom('vitest/browser', './pages.testing');

describe('motion/no-tight-window', () => {
  it('reports a window exactly when a round trip is awaited between its start and its end', () => {
    fc.assert(
      fc.property(
        browserModule,
        steps,
        recorded,
        steps,
        steps,
        (from, before, window, during, after) => {
          const lines = [
            `import { cdp, page, userEvent } from '${from}';`,
            "it('slides', async () => {",
            ...before.map(({ code }) => code),
            window.start,
            ...during.map(({ code }) => code),
            window.end,
            ...after.map(({ code }) => code),
            '});',
          ];
          reports(
            'no-tight-window',
            noTightWindow,
            lines.join('\n'),
            from === 'vitest/browser' && during.some(({ roundTrip }) => roundTrip)
              ? [{ messageId: 'window', line: before.length + 3 }]
              : [],
          );
        },
      ),
    );
  });
});

/** A matcher, and what its failure shows: whether it's a threshold, and whether it says little. */
const matcher = fc.constantFrom(
  { code: '.toBeLessThan(500)', threshold: true, saysLittle: true },
  { code: '.toBeGreaterThanOrEqual(500)', threshold: true, saysLittle: true },
  { code: '.toBe(true)', threshold: false, saysLittle: true },
  { code: '.toEqual(null)', threshold: false, saysLittle: true },
  { code: '.toStrictEqual(undefined)', threshold: false, saysLittle: true },
  { code: '.toBeDefined()', threshold: false, saysLittle: true },
  { code: '.not.toBe(5)', threshold: false, saysLittle: true },
  { code: '.toBe(5)', threshold: false, saysLittle: false },
  { code: '.toStrictEqual([])', threshold: false, saysLittle: false },
);

/** A value, whether it's a time on the page's clock, and which moment the page gives, if it's one. */
const source = fc.oneof(
  fc
    .constantFrom('performance.now()', 'window.performance.now()', 'document.timeline.currentTime')
    .map((code) => ({ code, time: true, moment: undefined })),
  fc
    .constantFrom('event.timeStamp', 'sentAt')
    .map((code) => ({ code, time: true, moment: 'timeStamp' })),
  fc
    .constantFrom('slide.startTime', 'began', 'shown')
    .map((code) => ({ code, time: true, moment: 'startTime' })),
  fc
    .constantFrom(
      'clock.now()',
      'slide.currentTime',
      'slide.duration',
      'topOf(row)',
      'drawnBy(performance.now())',
      "'performance.now()'",
    )
    .map((code) => ({ code, time: false, moment: undefined })),
);

/** What a value may go through on its way to the assertion, and stay a time, if not the moment as it came. */
const through = fc.array(
  fc.constantFrom(
    { wrap: (code: string) => `(${code} - since)`, changes: true },
    { wrap: (code: string) => `Number(${code})`, changes: false },
    { wrap: (code: string) => `Math.round(${code})`, changes: false },
    { wrap: (code: string) => `(${code} ?? 0)`, changes: false },
    { wrap: (code: string) => `(${code} ?? since)`, changes: true },
    { wrap: (code: string) => `(late ? 0 : ${code})`, changes: true },
    { wrap: (code: string) => `(${code} as number)`, changes: false },
  ),
  { maxLength: 3 },
);

/**
 * How the value reaches the assertion: written there, or through names of its own. `alone` is
 * whether it's all they were ever given, and `time` whether they were given a time besides it.
 */
const route = fc.constantFrom(
  (code: string) => ({ set: '', read: code, alone: true, time: false }),
  (code: string, i: number) => ({
    set: `const held${i} = ${code}; `,
    read: `held${i}`,
    alone: true,
    time: false,
  }),
  (code: string, i: number) => ({
    set: `const { held${i} = ${code} } = rows; `,
    read: `held${i}`,
    alone: false,
    time: false,
  }),
  (code: string, i: number) => ({
    set: `let at${i} = 0; at${i} = ${code}; const held${i} = at${i}; `,
    read: `held${i}`,
    alone: false,
    time: false,
  }),
  (code: string, i: number) => ({
    set: `let held${i} = ${code}; if (late) { held${i} = rows; } `,
    read: `held${i}`,
    alone: false,
    time: false,
  }),
  (code: string, i: number) => ({
    set: `let held${i} = performance.now(); held${i} = ${code}; `,
    read: `held${i}`,
    alone: false,
    time: true,
  }),
);

/** What a value is checked against: a limit, the start of the clock, or a moment the page gives. */
const limit = fc.constantFrom('500', '500', '0', 'lift.timeStamp', 'rise.startTime');

/** The message a check is given, if any, and whether it says anything. */
const message = fc.constantFrom(
  { text: undefined, says: false },
  { text: "''", says: false },
  { text: "'Too slow.'", says: true },
);

/** A line that checks a value, and what the rule must report on it. */
const check = fc
  .record({
    source,
    through,
    route,
    matcher,
    limit,
    message,
    polled: fc.boolean(),
    side: fc.constantFrom('value', 'matcher', 'compared'),
  })
  .map(
    ({
      source: { code, time, moment },
      through: wraps,
      route: by,
      matcher: to,
      limit: against,
      message: { text, says },
      polled,
      side,
    }) => {
      const messageId = polled ? 'poll' : 'clock';
      // Only a threshold can be turned round, so its value is what the matcher is given.
      const turned = !polled && to.threshold && side === 'matcher';
      const compared = !polled && side === 'compared';
      // Which of two events, or animations, came first is no time limit, nor is having one at all.
      const { alone, time: timeBesides } = by('', 0);
      const asItCame = alone && !wraps.some(({ changes }) => changes) ? moment : undefined;
      const limited = against.endsWith(`.${asItCame}`) || against === '0';
      const timed =
        (time || timeBesides || against.includes('.')) && !(asItCame !== undefined && limited);
      const reported = !says && (polled ? to.saysLittle : timed && (to.threshold || compared));
      return {
        write: (index: number) => {
          const { set, read } = by(
            wraps.reduce<string>((value, { wrap }) => wrap(value), code),
            index,
          );
          if (polled) {
            const options = text === undefined ? '' : `, { message: ${text} }`;
            return `${set}await expect.poll(() => ${read}${options})${to.code};`;
          }
          const named = text === undefined ? '' : `, ${text}`;
          if (turned) return `${set}expect(${against}${named}).toBeGreaterThan(${read});`;
          if (compared) return `${set}expect(${read} < ${against}${named})${to.code};`;
          const ending = to.threshold ? to.code.replace('500', against) : to.code;
          return `${set}expect(${read}${named})${ending};`;
        },
        messageIds: reported ? [messageId] : [],
      };
    },
  );

describe('motion/named-timing', () => {
  it('reports exactly the unnamed retries whose failure says little, and the unnamed thresholds on a time', () => {
    fc.assert(
      fc.property(fc.array(check, { minLength: 1, maxLength: 10 }), (checks) => {
        reports(
          'named-timing',
          namedTiming,
          [
            'const { startTime: began } = slide, { startTime: shown = 0 } = fade, { timeStamp: sentAt } = event;',
            ...checks.map(({ write }, index) => write(index)),
          ].join('\n'),
          checks.flatMap(({ messageIds }, index) =>
            messageIds.map((messageId) => ({ messageId, line: index + 2 })),
          ),
        );
      }),
    );
  });
});
