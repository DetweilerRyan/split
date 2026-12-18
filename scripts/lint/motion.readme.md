# `motion/no-wait` and `motion/no-real-time`

Two [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rules about what a browser test waits for. `motion/no-wait` refuses the waits a [motion test](../../docs/engineering/testing/motion-testing.md) builds for itself. [`motion/no-real-time`](#motionno-real-time) refuses waits on real time or real motion in any other browser test, and in a test helper.

## `motion/no-wait`

`motion/no-wait` refuses the waits a motion test builds for itself. [Component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one) bans waits of a test's own, apart from the exceptions it lists, and this rule refuses what can be told from syntax. It follows globals through oxlint's scope analysis, so it needs no type information.

The plugin is one file, [`motion.ts`](motion.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

### Using it

- **Where it's on:** `.oxlintrc.json` loads it as a JS plugin, and turns the rule on for motion files only: `**/*.motion.browser.test.ts` and `**/*.motion.browser.test.tsx`.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

### What it reports

- **A timer or a frame:** the globals `setTimeout`, `setInterval`, `requestAnimationFrame` and `requestIdleCallback`, wherever they're named, called or not, and the same names read from `window`, `globalThis` or `self`, as `window.setTimeout` or `self['setTimeout']`.
- **A promise built in the file:** `new Promise(…)` and `Promise.withResolvers()`, of the global `Promise`. A wait for an event goes in a helper that names it instead.
- **`vi.waitUntil(…)`,** which retries until a value is truthy but asserts nothing. Assert with `expect.poll` or `vi.waitFor` instead.

```ts
// ❌ Waits for a guess at how long the slide plays
await new Promise((resolve) => setTimeout(resolve, 600));

// ❌ Waits for the next frame
await new Promise(requestAnimationFrame);

// ❌ A wait for an event, built in the test
await new Promise((resolve) => {
  document.addEventListener('scroll', resolve, { once: true });
});

// ✅ What the change played, over a recording window
const played = animationsWithin(SETTLES_MS);

// ✅ A wait for a scroll to start or to end, through a helper that names it
await scrollStarts();
```

To fix one, make a wait the testing documents allow: an assertion that retries, a wait for animations or a scroll to start or to end, or a recording window.

### What it allows

- **Vitest's retrying assertions:** `expect.element`, `expect.poll` and `vi.waitFor`.
- **Awaiting what the page gives:** an animation's `finished`, `document.activeViewTransition?.finished`, and `Promise.all` or `Promise.resolve`.
- **A call to a helper,** such as `animationsWithin`, `settled()`, `scrollStarts()` or `scrollEnds()`.
- **A fake scheduler's time,** such as `wait(149)` or `scheduler.advance(1)`, which a test moves by hand.
- **A name that isn't the global:** another object's method or key, such as a fake's `clock.setTimeout` or `{ setTimeout: 1 }`, a local that shadows a timer or `Promise`, and `Promise` as a type.

### What it doesn't report

A clean run doesn't prove a motion test makes only the waits the documents allow. The rule doesn't report:

- **A wait inside a helper,** such as one in a `.testing.ts` file, since it sees only the file it checks. The documents' rules hold there too, and `motion/no-real-time` checks a `.testing` file, but not a `.motion.testing` one.
- **A retry used to wait rather than to assert,** such as `expect.poll(() => true)`, which syntax can't tell from an assertion.
- **A loop of your own,** such as `while (!done()) await userEvent.tab()`, which syntax can't tell from a loop that does work.
- **An action inside an assertion's callback,** such as pausing animations inside `expect.poll`. [Component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one) keeps actions outside the assertion.
- **A timer or a promise reached another way,** which still waits:
  - `new globalThis.Promise(…)`, or `Promise` read from `window` or `self`;
  - a timer destructured from the global object, as `const { setTimeout } = window`;
  - a timer read through another path to the window, as `document.defaultView.setTimeout`;
  - the browser's global `scheduler`, as `scheduler.postTask(f, { delay: 100 })` or `scheduler.yield()`. The rule can't tell it from a fake scheduler a test names `scheduler`, as the repository's tests do.
- **A wait in any other test,** since `.oxlintrc.json` turns it on for motion files only.

## `motion/no-real-time`

A browser test, `<module>.browser.test.ts(x)` but not a motion test, runs under reduced motion on simulated time, and a test helper, `<module>.testing.ts(x)` but not a motion helper, works on simulated time and real time, as [testing conventions](../../docs/engineering/testing/testing-conventions.md#which-project-a-test-belongs-in) says. This rule refuses what can be told from syntax of a wait on real time or real motion in either.

### Using it

- **Where it's on:** `.oxlintrc.json` turns it on for `**/*.browser.test.ts`, `**/*.browser.test.tsx` and `**/*.testing.*`. Overrides after those turn it off for motion tests and for motion helpers, `**/*.motion.testing.{ts,tsx}`. A browser test of a motion helper, `*.motion.testing.browser.test.tsx`, stays checked.
- **Its option:** `{ "helpers": true }`, which `.oxlintrc.json` gives it for `**/*.testing.*`, also refuses the browser's own scrolling, as [What it reports](#what-it-reports-1) says. A browser test may still wait for that scrolling, so it's off there.
- **Requirements:** those of `motion/no-wait`.

### What it reports

- **A timer that waits for time to pass:** the globals `setTimeout`, `setInterval` and `requestIdleCallback`, wherever they're named, and the same names read from `window`, `globalThis` or `self`, cast or not, as `(window as Window).setTimeout`.
- **A frame after a frame:** `requestAnimationFrame` in a loop's body, or in the function a `new` expression in one is given, as `while (moving()) await new Promise(requestAnimationFrame)`; given the function it's called in, as `function look() { requestAnimationFrame(look); }`; or called in a function that calls itself, as `function look() { requestAnimationFrame(() => look()); }` or `async function again() { await new Promise(requestAnimationFrame); if (moving()) return again(); }`. A function is known by its declared name or the name of the variable that holds it.
- **The real scheduler,** `createScheduler`, imported by name or read from a namespace the file imports, as `clock.createScheduler` after `import * as clock from '@/utils/scheduler'`. A helper takes its scheduler from the test.
- **With `helpers`, the browser's own scrolling:** a listener added for `scrollend`, named in a string or a template literal with nothing in it, or `onscrollend` set, and `userEvent.wheel`, which the browser scrolls for smoothly on real time.
- **A wait for an animation or a transition:** a listener added, named in a string or a template literal with nothing in it, for `animationstart`, `animationend`, `animationcancel`, `animationiteration`, `transitionrun`, `transitionstart`, `transitionend` or `transitioncancel`, and a handler set as the same name after `on`, as `row.onanimationend = done`.
- **An animation waited on:** `getAnimations`, `activeViewTransition` or `animate`, as any object's member, when its `finished` is read, when it's awaited itself, or when a `Promise.all`, `allSettled`, `any` or `race` over it is awaited, as `row.animate(keyframes, 300).finished` or `await Promise.all(document.getAnimations().map(…))`.
- **Motion turned back on:** `emulateReducedMotion`, as any object's member.
- **A retry at a pace of its own:** an `interval` option given to `expect.poll`, `expect.element`, `vi.waitFor` or `vi.waitUntil`, as a wait for something to stay still for a while does.

```ts
// ❌ Times the app on the page's real clock
import { createScheduler } from '@/utils/scheduler';

// ❌ Waits for something to stay still over 600 ms
await expect.poll(() => still(), { interval: 200 }).toBe(true);

// ✅ Moves a fake scheduler on by hand
clock.advance(HOLD_MS);
```

To fix one in a browser test, check the outcome alone, which shows at once under reduced motion, or move the test to its module's motion file, as [motion testing](../../docs/engineering/testing/motion-testing.md#when-to-write-one) says. In a helper, wait for what the page does, or time it on the scheduler the test passes; move a helper that only works on real time to its module's `.motion.testing` file, as [testing conventions](../../docs/engineering/testing/testing-conventions.md#which-project-a-test-belongs-in) says.

### What it allows

- **Vitest's retrying assertions,** at their own pace, with a `timeout` or not.
- **A fake scheduler's time,** and the tap guard on it, as `guardTaps(clock)` and its `settled()`.
- **A frame,** `requestAnimationFrame`, outside a loop. On a fake clock, a frame is the page rendering what the test's last step changed, not time passing.
- **Animations read and checked,** as `await expect(document.getAnimations()).toStrictEqual([])`, or inside a retry's callback, as `expect.poll(() => document.activeViewTransition)`. Under reduced motion there are none to wait for. The same holds for a fake's `animate` handed to an assertion, and an `onanimationend` only read.
- **A promise,** such as a fake's answer the test settles by hand with `Promise.withResolvers`, and a listener for an event that isn't an animation's, such as a dialog's `close`.
- **A helper from a `.testing` file,** which works on simulated time. A motion helper, from a `.motion.testing` file, is refused by rev-dep instead, as [dependency direction](../../docs/engineering/dependency-direction.md) says.

### What it doesn't report

- **A wait inside a helper the file imports,** as for `motion/no-wait`. The rule checks the helper's own file when it's a `.testing` one.
- **A timer reached another way:** destructured from `window`, or read from an alias of it, as `const page = window; page.setTimeout(…)`; or `createScheduler` through a module that re-exports it.
- **A frame after a frame without a loop, asked for some other way,** as a frame's callback passed on to another function that asks for the next one, a method that calls itself through `this`, two functions that call each other, or a loop around a helper that waits for a frame. Calls are matched by name, so a function that calls an inner one of its own name counts as calling itself.
- **Reading the real clock,** as `performance.now()`. A helper may read it to say when something happened, as when a scroll starts; the rule can't tell that from timing a window of real time.
- **An animation's end reached another way:** an `animate()` whose result is kept and its `finished` read later, a JSX handler such as `onAnimationEnd`, or a listener whose event name isn't written out, as `addEventListener(name, done)` or a template literal with something in it.
- **The browser's own animated scrolling in a browser test,** after a key, the wheel or a finger, which reduced motion doesn't stop and a test reaches through `userEvent` or `cdp()`, and a wait for its `scrollend`, which the rule can't tell from an instant scroll's. [Motion testing](../../docs/engineering/testing/motion-testing.md#when-to-write-one) says when a test needs it.
- **The same scrolling in a helper, reached another way:** a key or a finger, through `userEvent.keyboard`, `cdp()` or a touch, which the rule can't tell from a key or a touch that scrolls nothing; the wheel through anything but `userEvent.wheel`; and `scrollend` named in a variable. A helper that must wait for a `scrollend` an instant scroll sends, which comes on simulated time too, says so in a line-level disable.

### What it reports that doesn't wait on real time

- **A loop that renders and waits one frame each time round,** such as drawing rows one by one on a fake clock. Render them all, then wait one frame.
- **A fake's own `animate` awaited,** as `await fake.animate()`, which the rule can't tell from an element's.

## Tests

- **[`motion.test.ts`](motion.test.ts)** runs each case of both rules through oxlint's `RuleTester`.
- **[`motion.property.test.ts`](motion.property.test.ts)** writes random test files for each rule, from a small grammar that knows which lines the rule must report:
  - for `motion/no-wait`, motion test files: waits the documents allow, waits built from a timer, a frame or a promise, and look-alikes;
  - for `motion/no-real-time`, browser test and helper files: simulated waits, waits on real time or real motion, and look-alikes.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the files each rule is on for.

## Changing this document

The reasons for the rules, and the options not taken, are in [motion.meta.md](motion.meta.md). Read it only when changing or questioning them.
