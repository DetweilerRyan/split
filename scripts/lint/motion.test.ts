import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { noRealTime, noWait } from './motion.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

describe('the motion plugin', () => {
  it('is named motion, so its rules are motion/no-wait and motion/no-real-time', () => {
    expect(plugin.meta.name).toBe('motion');
    expect(plugin.rules).toEqual({ 'no-wait': noWait, 'no-real-time': noRealTime });
  });
});

tester.run('no-wait', noWait, {
  valid: [
    // Vitest's retrying assertions, and waiting for animations or a view transition to end.
    'await expect.element(row).toBeVisible();',
    'await expect.poll(() => document.activeViewTransition).toBeNull();',
    // Handed to an awaited assertion, not awaited itself: animations, a fake's own `animate`, and
    // a handler of an animation's event, only read.
    'await expect(document.getAnimations()).toStrictEqual([]);',
    'await expect(fake.animate).toHaveBeenCalledWith(keyframes);\nexpect(row.onanimationend).toBeNull();',
    "await expect.poll(() => document.getAnimations().filter(({ playState }) => playState === 'running')).toStrictEqual([]);",
    "await vi.waitFor(() => expect(circles()).toStrictEqual(['C', 'D']), { timeout: 100 });",
    'await Promise.all(document.getAnimations().map(({ finished }) => finished));',
    'await document.activeViewTransition?.finished;',
    // The waits the helpers name: a recording window, and a scroll starting or ending.
    'const played = animationsWithin(SETTLES_MS);\nawait show(next);\nexpect(fades(await played)).toStrictEqual([]);',
    'const ended = scrollEnds();\nawait scrollDown(60);\nawait ended;',
    'window.scrollBy(0, 1);\nawait scrollStarts();',
    // A fake scheduler's time, which a test moves by hand.
    'wait(149);\nscheduler.advance(1);',
    // Another object's method, or a key, of a timer's name.
    'scheduler.setTimeout(f, 100);\nconst timers = { setTimeout: 1 };\nfake.requestAnimationFrame(f);',
    'window.scrollTo(0, 0);\nwindow[name](f);',
    // A local of a timer's name, or of Promise, which isn't the global.
    'function setTimeout(f: () => void) { f(); }\nsetTimeout(() => {});',
    'class Promise { constructor(f: () => void) { f(); } }\nnew Promise(() => {});',
    'const requestAnimationFrame = (f: () => void) => f();\nrequestAnimationFrame(() => {});',
    // Promise as a type, or its other methods.
    'function played(): Promise<number> { return Promise.resolve(1); }',
    'await Promise.all([a, b]);',
  ],
  invalid: [
    // Vitest's retry that asserts nothing.
    {
      code: 'await vi.waitUntil(() => ready());\nawait vi["waitUntil"](() => ready());',
      errors: [
        { messageId: 'waitUntil', line: 1 },
        { messageId: 'waitUntil', line: 2 },
      ],
    },
    // A sleep, however it's built.
    {
      code: 'await new Promise((resolve) => setTimeout(resolve, 600));',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: 'await new Promise((resolve) => window.setTimeout(resolve, 600));',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: "globalThis.setInterval(look, 16);\nself['setTimeout'](look, 16);",
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
      ],
    },
    // A frame, or an idle moment.
    {
      code: 'await new Promise(requestAnimationFrame);',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: 'requestAnimationFrame(() => requestAnimationFrame(next));\nrequestIdleCallback(next);',
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
      ],
    },
    // A timer handed on, or held under another name.
    {
      code: 'const sleep = setTimeout;\nsleep(f, 100);',
      errors: [{ messageId: 'timer', line: 1 }],
    },
    // A promise built for an event, which a helper that names it holds instead.
    {
      code: "await new Promise((resolve) => {\n  document.addEventListener('scroll', resolve, { once: true });\n});",
      errors: [{ messageId: 'promise', line: 1 }],
    },
    {
      code: "const { promise, resolve } = Promise.withResolvers();\ndocument.addEventListener('scrollend', resolve);\nawait promise;",
      errors: [{ messageId: 'promise', line: 1 }],
    },
  ],
});

tester.run('no-real-time', noRealTime, {
  valid: [
    // Vitest's retrying assertions, at their own pace, with a timeout or not.
    'await expect.element(row).toBeVisible();',
    'await expect.poll(() => onGone.mock.calls.length, { timeout: 2000 }).toBe(1);',
    'await vi.waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 100 });',
    // A fake scheduler's time, and the tap guard on it.
    'const clock = fakeScheduler();\nconst { settled } = guardTaps(clock);\nawait settled();\nclock.advance(HOLD_MS);',
    // A frame, which on a fake clock is the page rendering, not time passing, after a loop or in a
    // test a loop declares.
    'scheduler.advance(ms);\nawait new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });',
    'for (const row of rows) draw(row);\nawait new Promise(requestAnimationFrame);',
    'for (const name of names) it(name, async () => { await new Promise(requestAnimationFrame); });',
    // Animations read and checked at once, not waited on.
    'expect(document.getAnimations()).toStrictEqual([]);\nexpect(document.activeViewTransition).toBeNull();',
    'await expect.poll(() => document.activeViewTransition).toBeNull();',
    // A promise the test settles by hand, for a fake's answer.
    'const answer = Promise.withResolvers<number>();\nanswer.resolve(1);',
    // A listener for an event that isn't an animation's.
    "dialog.addEventListener('close', done);",
    // Another object's method of a timer's name, a key, a local, and a helper of the sheet's.
    'clock.setTimeout(f, 100);\nconst timers = { setInterval: 1 };',
    'function setTimeout(f: () => void) { f(); }\nsetTimeout(() => {});',
    "import { CallerOfSheet, useSheetCaller } from './Sheet.testing';",
    // The sheet's helpers on the test's fake clock, and the list's that work on either kind of
    // time: helpers that wait on real time only are in `.motion.testing` files, which rev-dep keeps
    // to motion tests.
    "import { atScrollWhere, sheetRises } from './Sheet.testing';\nconst risen = sheetRises({ scheduler: clock });",
    "import { fades, settled } from '../usePeopleInPlace.testing';\nimport type { Played } from './animations.testing';",
    // A name like the real scheduler's, which isn't.
    "import { fakeScheduler } from '@/utils/scheduler.testing';\nimport { framesOf } from './animationFrames.testing';",
    // The browser's own scrolling, which a browser test may still wait for: only a helper may not.
    "list.addEventListener('scrollend', done, { once: true });\nawait userEvent.wheel(list, { delta: { y: 40 } });",
    // A frame for another function, or one that asks for the next frame of something else.
    'function draw() { paint(); }\nrequestAnimationFrame(draw);\nfunction look() { requestAnimationFrame(() => done()); }',
    'function look() { requestAnimationFrame(draw); }\nconst step = () => window.requestAnimationFrame(look);',
    // A function that calls another of its name's, or calls itself with no frame in it.
    'function look() { requestAnimationFrame(() => other.look()); }\nfunction walk(node) { node.children.forEach((child) => walk(child)); }',
    // A template literal with something in it, which names no event of its own.
    'row.addEventListener(`${kind}end`, done);',
    // A namespace's other members, and another namespace's `createScheduler`.
    "import * as clock from '@/utils/scheduler';\nclock.timerDelay(5);\nconst fake = { createScheduler: 1 };\nfake.createScheduler;",
    // Another option of a retry, and an interval elsewhere.
    'const every = { interval: 200 };\nawait expect.poll(() => top(), { timeout: 5000 }).toBe(0);',
  ],
  invalid: [
    // A sleep, however the timer is reached.
    {
      code: "await new Promise((resolve) => setTimeout(resolve, 600));\nwindow.setInterval(look, 16);\nself['requestIdleCallback'](look);",
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
        { messageId: 'timer', line: 3 },
      ],
    },
    {
      code: '(window as Window).setTimeout(f, 10);\n(globalThis as typeof window).setInterval(f, 10);',
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
      ],
    },
    // A frame after a frame, in a loop, which waits for time to pass.
    {
      code: 'for (let i = 0; i < 10; i += 1) await new Promise(requestAnimationFrame);\nwhile (moving()) await new Promise((resolve) => window.requestAnimationFrame(resolve));',
      errors: [
        { messageId: 'frames', line: 1 },
        { messageId: 'frames', line: 2 },
      ],
    },
    {
      code: 'const sleep = setTimeout;\nsleep(f, 100);',
      errors: [{ messageId: 'timer', line: 1 }],
    },
    // The real scheduler, however it's imported.
    {
      code: "import { createScheduler } from '@/utils/scheduler';\nimport { createScheduler as real, timerDelay } from './scheduler';",
      errors: [
        { messageId: 'helper', line: 1 },
        { messageId: 'helper', line: 2 },
      ],
    },
    // A wait for an animation or a transition.
    {
      code: "row.addEventListener('animationend', done, { once: true });\ndocument.addEventListener('transitionend', done);\nrow.onanimationend = done;",
      errors: [
        { messageId: 'event', line: 1 },
        { messageId: 'event', line: 2 },
        { messageId: 'event', line: 3 },
      ],
    },
    // An animation waited on: awaited, or its `finished` read.
    {
      code: 'await Promise.all(document.getAnimations().map(({ finished }) => finished));\nawait document.activeViewTransition?.finished;\nconst played = row.animate(keyframes, 300).finished;\nawait Promise.allSettled(row.getAnimations().map((each) => each.finished));\nawait (document.activeViewTransition as ViewTransition).finished;',
      errors: [
        { messageId: 'animation', line: 1 },
        { messageId: 'animation', line: 2 },
        { messageId: 'animation', line: 3 },
        { messageId: 'animation', line: 4 },
        { messageId: 'animation', line: 5 },
      ],
    },
    // A frame after a frame with no loop: the function asks for a frame for itself.
    {
      code: 'function look() {\n  if (moving()) requestAnimationFrame(look);\n}\nconst step = () => {\n  window.requestAnimationFrame(step);\n};\nconst tick = function () {\n  requestAnimationFrame(tick);\n};',
      errors: [
        { messageId: 'frames', line: 2 },
        { messageId: 'frames', line: 5 },
        { messageId: 'frames', line: 8 },
      ],
    },
    // A frame after a frame through a function that only calls the one it's in, or through one that
    // calls itself again once its frame has come.
    {
      code: 'function look() {\n  requestAnimationFrame(() => look());\n}\nconst step = (at) => {\n  window.requestAnimationFrame(function () {\n    step(at + 1);\n  });\n};\nasync function again(left) {\n  await new Promise(requestAnimationFrame);\n  if (left > 0) return again(left - 1);\n}',
      errors: [
        { messageId: 'frames', line: 2 },
        { messageId: 'frames', line: 5 },
        { messageId: 'frames', line: 10 },
      ],
    },
    // A wait for an animation's event named in a template literal with nothing in it.
    {
      code: 'row.addEventListener(`animationend`, done);',
      errors: [{ messageId: 'event', line: 1 }],
    },
    // The real scheduler through a namespace the file imports.
    {
      code: "import * as clock from '@/utils/scheduler';\nconst real = clock.createScheduler(window);\nclock['createScheduler'];",
      errors: [
        { messageId: 'helper', line: 2 },
        { messageId: 'helper', line: 3 },
      ],
    },
    // Motion turned back on, which a motion test does.
    {
      code: 'await commands.emulateReducedMotion(false);',
      errors: [{ messageId: 'motion', line: 1 }],
    },
    // A retry at a pace of its own, as a wait for something to stay still.
    {
      code: 'await expect.poll(() => still(), { interval: 200, timeout: 5000 }).toBe(true);\nawait vi.waitFor(() => expect(still()).toBe(true), { interval: 100 });\nawait expect.element(row, { interval: 50 }).toBeVisible();\nawait vi.waitUntil(() => still(), { interval: 100 });',
      errors: [
        { messageId: 'interval', line: 1 },
        { messageId: 'interval', line: 2 },
        { messageId: 'interval', line: 3 },
        { messageId: 'interval', line: 4 },
      ],
    },
  ],
});

// In a test helper, `.oxlintrc.json` passes `helpers`, which also refuses the browser's own
// scrolling: a helper a browser test imports may not wait for it.
const inHelpers = [{ helpers: true }];

tester.run('no-real-time, in a helper', noRealTime, {
  valid: [
    // A scroll that starts, and what a browser test may do as well.
    { code: "document.addEventListener('scroll', started, { once: true });", options: inHelpers },
    { code: "await userEvent.click(row);\nconst name = 'scrollend';", options: inHelpers },
    { code: "expect('onscrollend' in document).toBe(false);", options: inHelpers },
    { code: "list.addEventListener('scroll', done);\nfake.wheel(40);", options: inHelpers },
  ],
  invalid: [
    // A wait for the end of a scroll, which the browser may animate.
    {
      code: "document.addEventListener('scrollend', done, { capture: true, once: true });\nlist.onscrollend = done;",
      options: inHelpers,
      errors: [
        { messageId: 'scroll', line: 1 },
        { messageId: 'scroll', line: 2 },
      ],
    },
    // The same, named in a template literal with nothing in it.
    {
      code: 'list.addEventListener(`scrollend`, done);',
      options: inHelpers,
      errors: [{ messageId: 'scroll', line: 1 }],
    },
    // The wheel, which the browser scrolls for smoothly.
    {
      code: 'await userEvent.wheel(document.body, { delta: { y: 40 } });',
      options: inHelpers,
      errors: [{ messageId: 'scroll', line: 1 }],
    },
    // What it refuses in a browser test, it refuses here too.
    {
      code: 'await new Promise((resolve) => setTimeout(resolve, 0));',
      options: inHelpers,
      errors: [{ messageId: 'timer', line: 1 }],
    },
  ],
});
