import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { namedTiming, noRawTouch, noRealTime, noTightWindow, noWait } from './motion.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

describe('the motion plugin', () => {
  it('is named motion, so its rules are motion/no-wait and the like', () => {
    expect(plugin.meta.name).toBe('motion');
    expect(plugin.rules).toEqual({
      'no-wait': noWait,
      'no-real-time': noRealTime,
      'no-raw-touch': noRawTouch,
      'no-tight-window': noTightWindow,
      'named-timing': namedTiming,
    });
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

tester.run('no-raw-touch', noRawTouch, {
  valid: [
    // A finger through the helpers, which wait for the page.
    'const finger = await putAFingerOn(next);\nawait liftTheFinger(finger);\nclock.advance(150);',
    // A mouse or a key, whose answer waits for the page, and commands that send no input.
    "await cdp().send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y });\nawait cdp().send('Input.dispatchKeyEvent', { type: 'keyDown' });",
    "await cdp().send('Page.getFrameTree');\nawait cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true });",
    // The command's name elsewhere, or a command only known as the test runs.
    "expect(sent).toHaveBeenCalledWith('Input.dispatchTouchEvent');\nsend('Input.dispatchTouchEvent');",
    'await cdp().send(command, { touchPoints: [] });\nawait cdp().send();\nawait cdp().send(`Input.${kind}`);',
  ],
  invalid: [
    // #475's, as it was before #477: the finger moved, and lifted, as the clock moved on.
    {
      code: "async function wiggleTheFinger(at: { readonly x: number; readonly y: number }) {\n  for (const x of [at.x + 30, at.x]) {\n    await cdp().send('Input.dispatchTouchEvent', {\n      type: 'touchMove',\n      touchPoints: [{ ...at, x }],\n    });\n  }\n}",
      errors: [{ messageId: 'touch', line: 3 }],
    },
    {
      code: "await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });\nclock.advance(150);\nawait expect.poll(gapsLeft).toBe(0);",
      errors: [{ messageId: 'touch', line: 1 }],
    },
    // The other touch command, and either sent through a session the test keeps, or spelt another way.
    {
      code: "await cdp().send('Input.synthesizeTapGesture', { x, y });\nconst session = cdp();\nawait session.send('Input.dispatchTouchEvent', lifted);\nawait session['send'](`Input.dispatchTouchEvent`, lifted);",
      errors: [
        { messageId: 'touch', line: 1 },
        { messageId: 'touch', line: 3 },
        { messageId: 'touch', line: 4 },
      ],
    },
  ],
});

const BROWSER = "import { cdp, page, userEvent } from 'vitest/browser';\n";

tester.run('no-tight-window', noTightWindow, {
  valid: [
    // #477's fix: recorded until the change has played.
    `${BROWSER}const recording = recordAnimations();\nawait userEvent.click(heading);\nawait expect.poll(gapsLeft).toBe(0);\nawait document.activeViewTransition?.finished;\nexpect(moves(recording.stop())).toHaveLength(1);`,
    // A change made in the page, with no round trip.
    `${BROWSER}const played = animationsWithin(SETTLES_MS);\nawait show(next);\nstore.removeParticipant(ben.id);\nclock.advance(149);\nexpect(fades(await played)).toStrictEqual([]);`,
    // An action before the window starts, or once it has been awaited.
    `${BROWSER}await userEvent.click(row);\nconst played = animationsWithin(SETTLES_MS);\nclock.advance(1);\nexpect(await played).toStrictEqual([]);\nawait userEvent.click(row);\nexpect(await played).toStrictEqual([]);`,
    `${BROWSER}await userEvent.click(row);\nexpect(await animationsWithin(SETTLES_MS)).toStrictEqual([]);\nawait userEvent.click(row);`,
    // A locator handed to an assertion, which looks from inside the page.
    `${BROWSER}const played = animationsWithin(SETTLES_MS);\nawait expect.element(page.getByRole('button')).toBeVisible();\nexpect(await played).toStrictEqual([]);`,
    // An action in a function that runs some other time, and another test's.
    `${BROWSER}const played = animationsWithin(SETTLES_MS);\nonTestFinished(async () => { await page.viewport(414, 896); });\nexpect(await played).toStrictEqual([]);`,
    `${BROWSER}it('a', async () => { const played = animationsWithin(600); expect(await played).toEqual([]); });\nit('b', async () => { await userEvent.click(row); });`,
    // A local of an action's name, or another module's.
    'const page = renderLongPage();\nconst played = animationsWithin(SETTLES_MS);\nawait page.scrollTo(200);\nexpect(await played).toStrictEqual([]);',
    `${BROWSER}async function local(page) {\n  const played = animationsWithin(SETTLES_MS);\n  await page.scrollTo(200);\n  return moves(await played);\n}`,
    "import { page } from './pages';\nconst played = animationsWithin(SETTLES_MS);\nawait page.open();\nexpect(await played).toStrictEqual([]);",
    // A locator's look from inside the page, whoever waits for it.
    `${BROWSER}const played = animationsWithin(600);\nconst button = await page.getByText('Pay').findElement();\nawait page.getByText('Pay').query()?.animate(fade).finished;\nawait page.getByText('Pay').element().animate(fade).finished;\nawait page.getByText('Pay').elements()[0]?.animate(fade).finished;\nexpect(await played).toStrictEqual([]);`,
    // A locator kept, and only handed to an assertion, and a variable that may hold something else.
    `${BROWSER}const button = page.getByRole('button');\nlet person = userEvent;\nperson = fake;\nconst played = animationsWithin(600);\nawait expect.element(button).toBeVisible();\nawait person.tab();\nexpect(await played).toStrictEqual([]);`,
    // A window nothing awaits, and a recording of some other kind.
    `${BROWSER}const played = animationsWithin(SETTLES_MS);\nawait userEvent.click(row);`,
    `${BROWSER}const played = somethingElse(SETTLES_MS);\nawait userEvent.click(row);\nexpect(await played).toStrictEqual([]);`,
  ],
  invalid: [
    // #475's, as it was before #477.
    {
      code: `${BROWSER}const played = animationsWithin(SETTLES_MS);\nawait userEvent.click(screen.getByRole('heading', { name: 'Who are you?' }));\n\nexpect(moves(await played)).toHaveLength(1);\nexpect(topOf(row(screen, 'Carol'))).toBe(bobsTop);`,
      errors: [{ messageId: 'window', line: 2, data: { action: 'userEvent' } }],
    },
    // Each other round trip, with more between, as in a loop.
    {
      code: `${BROWSER}const played = animationsWithin(600);\nfor (const key of keys) {\n  await cdp().send('Input.dispatchKeyEvent', key);\n}\nexpect(await played).toStrictEqual([]);`,
      errors: [{ messageId: 'window', line: 2, data: { action: 'cdp' } }],
    },
    {
      code: `${BROWSER}const played = animationsWithin(600, list);\nawait show(next);\nawait page.getByRole('button').click();\nconst [slide] = moves(await played);`,
      errors: [{ messageId: 'window', line: 2, data: { action: 'page' } }],
    },
    // Under another name, and with what it played worked out in the same breath.
    {
      code: "import { userEvent as person } from 'vitest/browser';\nconst slides = animationsWithin(600).then(moves);\nawait person.tab();\nexpect(await slides).toHaveLength(1);",
      errors: [{ messageId: 'window', line: 2, data: { action: 'userEvent' } }],
    },
    // Kept in a `const` first: a locator, an action, what acts, or one through another.
    {
      code: `${BROWSER}const button = page.getByRole('button');\nconst { click } = userEvent;\nconst person = userEvent;\nconst pay = button.first();\nconst a = animationsWithin(600);\nawait button.click();\nawait a;\nconst b = animationsWithin(600);\nawait click(row);\nawait b;\nconst c = animationsWithin(600);\nawait person.tab();\nawait c;\nconst d = animationsWithin(600);\nawait pay.click();\nawait d;\nconst e = animationsWithin(600);\nconst tapped = userEvent.click(row);\nawait tapped;\nawait e;`,
      errors: [6, 9, 12, 15, 18].map((line) => ({ messageId: 'window', line })),
    },
    // Each window on its own: the second's is awaited before the tap.
    {
      code: `${BROWSER}it('slides', async () => {\n  const whole = animationsWithin(2000);\n  const first = animationsWithin(600);\n  expect(await first).toStrictEqual([]);\n  await userEvent.click(row);\n  expect(await whole).toHaveLength(1);\n});`,
      errors: [{ messageId: 'window', line: 3 }],
    },
  ],
});

/** The matchers that check a value against a threshold. */
const thresholds = [
  'toBeLessThan',
  'toBeLessThanOrEqual',
  'toBeGreaterThan',
  'toBeGreaterThanOrEqual',
];

tester.run('named-timing', namedTiming, {
  valid: [
    // A retry that names what never happened, or may.
    "await expect.poll(tapped, { message: 'The sheet never started leaving.' }).toBeDefined();",
    'await expect.poll(sliding, { timeout: 5000, message: `No slide: ${why}` }).toBe(true);',
    'await expect.poll(sliding, waiting).toBe(true);\nawait expect.poll(sliding, { ...waiting }).toBe(true);',
    // A retry against a value, whose failure gives what it waited for and what came instead.
    // #475's failing assertion is one: a message there couldn't have named the touch that was late.
    'await expect.poll(gapsLeft).toBe(0);\nawait expect.poll(() => topOf(next)).toBe(leavingTop);\nawait expect.poll(() => names()).toStrictEqual([]);',
    // A locator's own retry, and another object's poll.
    'await expect.element(row).not.toBeInTheDocument();\nawait queue.poll(next).toBe(true);',
    // A time that names its cause.
    "expect(performance.now() - since, 'The tap came too late: the machine was too slow.').toBeLessThan(500);",
    // Values that aren't times on the page's clock.
    'expect(slides.length).toBeGreaterThan(0);\nexpect(box.bottom).toBeLessThanOrEqual(window.innerHeight);\nexpect(slide.duration).toBeLessThan(150);',
    'expect(animation.currentTime).toBeGreaterThan(300);\nexpect(scheduler.now()).toBeGreaterThan(300);\nexpect(top < bottom).toBe(true);',
    // A time that's only checked to be there, or handed to what gives back something else.
    'const at = performance.now();\nexpect(at).not.toBeNaN();\nexpect(at).toBe(500);\nexpect(slidesSince(at)).toBeGreaterThan(3);',
    // The order of two moments the page gives, however each is read, and a check against 0.
    'expect(fade.startTime).toBeLessThan(slide.startTime);\nexpect(Number(fade.startTime)).toBeLessThanOrEqual(Number(slide.startTime));\nexpect(press.timeStamp < lift.timeStamp).toBe(true);\nexpect(Number(fade.startTime ?? 0)).toBeLessThan(Math.max(Number(slide.startTime), Number(rise.startTime)));',
    'const { startTime: first } = fade;\nconst last = slide.startTime;\nexpect(last).toBeGreaterThan(first);',
    'expect(slide.startTime as number).toBeGreaterThan(0);\nexpect(0).toBeLessThan(lift.timeStamp);\nexpect(lift.timeStamp > 0).toBe(true);',
    // The same, through a default, or with another moment of its kind to fall back on.
    'const { startTime = 0 } = fade;\nconst { startTime: last = 0 } = slide;\nexpect(startTime).toBeLessThan(last);\nexpect(fade.startTime ?? rise.startTime).toBeLessThan(last);\nexpect(fade.startTime || 0).toBeLessThan(last);',
    // A name of its own, shadowing one that holds a time.
    'const held = performance.now() - since;\nfunction check(held) { expect(held).toBeLessThan(500); }',
    // Names that are worked out from each other.
    'let last = 0;\nlet before = 0;\nfunction swap() { last = before; before = last; }\nexpect(last).toBeLessThan(5);',
    // No matcher, or nothing to check.
    'expect(performance.now());\nexpect.poll(sliding);\nexpect();',
    // #468's, as it was before #477: a tap it expects ignored, with no time in what it checks.
    'await wait(300);\nconst yes = screen.getByRole("button");\nawait userEvent.click(yes);\nexpect(onYes).not.toHaveBeenCalled();',
  ],
  invalid: [
    // Two of the tap guard's, as they were before #477, waiting for a transition a busy machine can miss.
    {
      code: 'await expect.poll(() => document.activeViewTransition ?? null).not.toBeNull();',
      errors: [{ messageId: 'poll', line: 1 }],
    },
    // Each other matcher whose failure says little, with options that name nothing.
    {
      code: "await expect.poll(sliding).toBe(true);\nawait expect.poll(sliding, { timeout: 5000 }).toStrictEqual(false);\nawait expect.poll(tapped, { message: '' }).toBeDefined();\nawait expect.poll(() => sheet.scrollTop).toBeGreaterThan(0);\nawait expect.poll(names).not.toContain('Cy');\nawait expect.poll(tapped, { message: '  ' }).toBeDefined();",
      errors: [1, 2, 3, 4, 5, 6].map((line) => ({ messageId: 'poll', line })),
    },
    ...[
      'toBeTruthy',
      'toBeFalsy',
      'toBeDefined',
      'toBeUndefined',
      'toBeNull',
      'toBeNaN',
      ...thresholds,
    ].map((matcher) => ({
      name: `a poll ending in ${matcher}`,
      code: `await expect.poll(read).${matcher}(5);`,
      errors: [{ messageId: 'poll', line: 1 }],
    })),
    ...['toBe', 'toEqual', 'toStrictEqual'].map((matcher) => ({
      name: `a poll ending in ${matcher}, of a yes or no`,
      code: ['true', 'false', 'null', 'undefined']
        .map((value) => `await expect.poll(read).${matcher}(${value});`)
        .join('\n'),
      errors: [1, 2, 3, 4].map((line) => ({ messageId: 'poll', line })),
    })),
    // Each threshold, and each comparison before it's checked, on a time.
    ...thresholds.map((matcher) => ({
      name: `a time given to ${matcher}`,
      code: `expect(performance.now() - since).${matcher}(500);`,
      errors: [{ messageId: 'clock', line: 1 }],
    })),
    ...['<', '<=', '>', '>='].map((comparison) => ({
      name: `a time compared with ${comparison}`,
      code: `expect(performance.now() - since ${comparison} 500).toBe(true);`,
      errors: [{ messageId: 'clock', line: 1 }],
    })),
    // Each way a value stays a time, and each word before a matcher.
    {
      code: 'expect(slide.startTime!).toBeLessThan(500);\nexpect(slide?.startTime).toBeLessThan(500);\nexpect(slide.startTime satisfies unknown).toBeLessThan(500);\nexpect(late && slide.startTime).toBeLessThan(500);\nexpect(late ? slide.startTime : 1).toBeLessThan(500);\nexpect(late ? 1 : slide.startTime).toBeLessThan(500);\nexpect(-slide.startTime).toBeLessThan(500);\nexpect(await slide.startTime).toBeLessThan(500);\nexpect(slide.startTime).not.toBeLessThan(500);\nawait expect(slide.startTime).resolves.toBeLessThan(500);\nawait expect(slide.startTime).rejects.toBeLessThan(500);',
      errors: Array.from({ length: 11 }, (_, index) => ({ messageId: 'clock', line: index + 1 })),
    },
    // Two moments, but a limit on the time between them, or on how long one was ago.
    {
      code: 'expect(lift.timeStamp - press.timeStamp).toBeLessThan(500);\nexpect(lift.timeStamp).toBeLessThan(press.timeStamp + 500);\nexpect(lift.timeStamp).toBeLessThan(performance.now());\nexpect(slide.startTime).toBeLessThan(document.timeline.currentTime);',
      errors: [1, 2, 3, 4].map((line) => ({ messageId: 'clock', line })),
    },
    // An event against an animation, and a limit written as what's left of it, or around a choice.
    {
      code: 'expect(lift.timeStamp).toBeLessThan(slide.startTime);\nexpect(until - performance.now()).toBeGreaterThan(0);\nexpect(lift.timeStamp - press.timeStamp > 0).toBe(true);\nexpect(late ? fade.startTime : 5).toBeLessThan(slide.startTime);\nexpect(late ? performance.now() : fade.startTime).toBeLessThan(slide.startTime);\nlet until2 = fade.startTime;\nuntil2 += 500;\nexpect(slide.startTime).toBeLessThan(until2);\nlet first = fade.startTime;\nif (late) first = performance.now();\nexpect(first).toBeLessThan(slide.startTime);\nlet last = last;\nexpect(slide.startTime).toBeLessThan(last);',
      errors: [1, 2, 3, 4, 5, 8, 11, 13].map((line) => ({ messageId: 'clock', line })),
    },
    // Given something else since, or only after the check: a variable that ever held a time counts as one.
    {
      code: 'let at = performance.now();\nat = rows.length;\nexpect(at).toBeLessThan(500);\nlet sent = 0;\nexpect(sent).toBeLessThan(500);\nsent = performance.now();',
      errors: [3, 5].map((line) => ({ messageId: 'clock', line })),
    },
    // Taken out of an object with a default, or given a time as one.
    {
      code: 'const { startTime = 0 } = slide;\nexpect(startTime).toBeLessThan(500);\nconst { startTime: began = 0 } = slide;\nexpect(began).toBeLessThan(500);\nslides.forEach(({ startTime: at = 0 }) => expect(at).toBeLessThan(500));\nconst { seen = performance.now() } = slide;\nexpect(seen).toBeLessThan(500);\nconst { startTime: first = performance.now() } = fade;\nexpect(first).toBeLessThan(slide.startTime);',
      errors: [2, 4, 5, 7, 9].map((line) => ({ messageId: 'clock', line })),
    },
    // A sum of two moments, and a time added to what wasn't one.
    {
      code: 'let sum = fade.startTime;\nsum += rise.startTime;\nexpect(sum).toBeLessThan(slide.startTime);\nlet total = 0;\ntotal += performance.now();\nexpect(total).toBeLessThan(500);',
      errors: [3, 6].map((line) => ({ messageId: 'clock', line })),
    },
    // A moment with a time to fall back on that isn't one of its kind, or that only leads to one.
    {
      code: 'expect(fade.startTime ?? performance.now()).toBeLessThan(slide.startTime);\nexpect(fade.startTime ?? lift.timeStamp).toBeLessThan(slide.startTime);\nexpect(slide.startTime && performance.now()).toBeGreaterThan(0);',
      errors: [1, 2, 3].map((line) => ({ messageId: 'clock', line })),
    },
    // Given a time since, worked on since, or given one in a function that may have run.
    {
      code: 'let at = 0;\nat = performance.now();\nexpect(at).toBeLessThan(500);\nlet held = performance.now();\nheld -= since;\nexpect(held).toBeLessThan(500);\nlet before = 0;\nlet last = 0;\nfunction scrolled() {\n  before = last;\n  last = performance.now();\n}\nexpect(before).toBeLessThan(500);\nlet sent = performance.now();\nonReset(() => { sent = 0; });\nexpect(sent).toBeLessThan(500);',
      errors: [3, 6, 13, 16].map((line) => ({ messageId: 'clock', line })),
    },
    // The closing sheet's, from #467, which a busy machine failed with two numbers.
    {
      code: 'let covered = 0;\nconst uncovered = atScrollWhere(() => {\n  covered = performance.now();\n  return false;\n});\nexpect(performance.now() - covered).toBeLessThan(HOLD_MS);\nconst held = performance.now() - covered;\nexpect(held).toBeGreaterThanOrEqual(HOLD_MS);\nexpect(held).toBeLessThan(HOLD_MS + SLACK_MS);',
      errors: [6, 8, 9].map((line) => ({ messageId: 'clock', line })),
    },
    // Each other time on the page's clock.
    {
      code: 'expect(document.timeline.currentTime).toBeLessThan(500);\nexpect(event.timeStamp - sent).toBeLessThan(500);\nexpect(Number(slide.startTime)).toBeLessThanOrEqual(500);\nexpect(window.performance.now()).toBeGreaterThan(500);',
      errors: [1, 2, 3, 4].map((line) => ({ messageId: 'clock', line })),
    },
    // Taken out of an object, worked out on the way, or on the matcher's side.
    {
      code: "const { startTime: began } = slide;\nexpect(Math.round((began ?? 0) as number)).toBeLessThan(500);\nslides.forEach(({ startTime }) => expect(startTime).toBeLessThan(500));\nexpect(500).toBeGreaterThan(late ? -began : 0);\nexpect(began, '').toBeLessThan(500);",
      errors: [2, 3, 4, 5].map((line) => ({ messageId: 'clock', line })),
    },
  ],
});
