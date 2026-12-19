# `motion/*`

[oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rules about what a browser test waits for, and how it times it:

| Rule                                               | On for                                   | Refuses                                                   |
| :------------------------------------------------- | :--------------------------------------- | :-------------------------------------------------------- |
| [`motion/no-wait`](#motionno-wait)                 | motion tests                             | a wait the test builds for itself                         |
| [`motion/no-real-time`](#motionno-real-time)       | any other browser test, and test helpers | a wait on real time or real motion                        |
| [`motion/no-raw-touch`](#motionno-raw-touch)       | motion tests                             | a touch sent straight to the browser                      |
| [`motion/no-tight-window`](#motionno-tight-window) | motion tests                             | a fixed recording window around an action's round trip    |
| [`motion/named-timing`](#motionnamed-timing)       | motion tests                             | a timing check whose failure wouldn't say what went wrong |

A motion test is one [motion testing](../../docs/engineering/testing/motion-testing.md) describes. The last three keep one from passing or failing by how busy the machine is.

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

## `motion/no-raw-touch`

The browser answers a touch command once it has taken the touch, which can be before the page's listeners have run. A test that then moves a clock on, or checks something, races the page.

It's on for motion files, as `motion/no-wait` is, with the same requirements.

### What it reports

`Input.dispatchTouchEvent` and `Input.synthesizeTapGesture`, as the first argument of any object's `send`, written as a string or a template literal with nothing in it.

```ts
// ❌ The clock can move before the page hears the lift
await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
clock.advance(150);

// ✅ Resolves once the page has handled the lift
await liftTheFinger(finger);
clock.advance(150);
```

To fix one, send the touch through a helper in a `.testing` or `.motion.testing` file, which waits for the page's own event. For a drag the browser scrolls for, wait for the lift, which the page still gets, on what the finger went down on.

### What it doesn't report

- **A mouse or key command,** such as `Input.dispatchMouseEvent`, whose answer waits for the page.
- **A touch in a helper that doesn't wait for the page,** since the rule is off there, or one in a browser test that isn't a motion test.
- **A command it can't read,** such as one named in a variable, or a `send` taken off its object.
- **Another command that makes touches,** such as `Input.synthesizeScrollGesture`.

## `motion/no-tight-window`

A window of real time, as `animationsWithin(600)` records, runs on while the test waits for an action's round trip to the browser. On a busy machine the round trip can use the window up, so what the action played is missed.

It's on for motion files, as `motion/no-wait` is, with the same requirements.

### What it reports

A call of `animationsWithin` kept in a variable, when the test awaits an action after the window starts and before the first `await` of that variable, in the same function. An action is a call that starts from `userEvent`, `cdp` or `page`, imported by name from `vitest/browser`, under that name or another, or from a `const` that holds one, as `button` in `const button = page.getByRole('button')` or `click` in `const { click } = userEvent`.

```ts
// ❌ The click's round trip can outlast the window
const played = animationsWithin(SETTLES_MS);
await userEvent.click(redeem);
expect(await played).toHaveLength(1);

// ✅ Recorded until the change has played, however long the click takes
const recording = recordAnimations();
await userEvent.click(redeem);
await expect.element(voucher).not.toBeInTheDocument();
await document.activeViewTransition?.finished;
expect(recording.stop()).toHaveLength(1);
```

When nothing should play, nothing says when to stop. [Motion testing](../../docs/engineering/testing/motion-testing.md#writing-one) says what to record then.

### What it doesn't report

- **A change made in the page,** such as a render or a store's change, or a locator of `page`'s handed to an assertion, as `await expect.element(page.getByText('Redeemed')).toBeVisible()`.
- **An action it can't see:**
  - one inside a helper, such as `await scrollDown(60)`, or in a call's arguments, as `await settles(userEvent.click(redeem))`;
  - one through a locator the test was given, as `await screen.getByRole('button').click()`;
  - one through `commands`, a namespace import, or a variable declared with `let`;
  - one through a `const` that holds a choice, as `const button = late ? page.getByText('Pay') : other`, or that's taken from an array;
  - one awaited in a `Promise.all`, as `await Promise.all([animationsWithin(600), userEvent.click(redeem)])`.
- **A locator's look from inside the page:** `element()`, `elements()`, `query()` and `findElement()`, which make no round trip, and what's done with what they give.
- **A window it can't follow:** one assigned to a variable declared earlier, kept in a second variable, as `const slides = played.then(moves)`, returned or handed on before it's awaited, never awaited in the file, or started by a helper other than `animationsWithin`.

It reads the file from top to bottom, so it takes an action in one branch to come before an `await` in the next.

## `motion/named-timing`

A timing check can fail because the app is wrong or because the machine was busy. This rule asks for a message where the failure's own text wouldn't show what the test was waiting to see.

It's on for motion files, as `motion/no-wait` is, with the same requirements.

### What it reports

- **An `expect.poll` with no `message`, whose failure doesn't show what the test was waiting to see:**
  - a threshold, which shows a number and a limit: `toBeLessThan`, `toBeLessThanOrEqual`, `toBeGreaterThan` or `toBeGreaterThanOrEqual`;
  - a yes or no: `toBe`, `toEqual` or `toStrictEqual` of `true`, `false`, `null` or `undefined`, `toBeTruthy`, `toBeFalsy`, `toBeDefined`, `toBeUndefined`, `toBeNull` or `toBeNaN`;
  - any matcher after `.not`.
- **An `expect` with no message that checks a time on the page's clock against a threshold,** on either side, or that checks a comparison of one, as `expect(performance.now() - since < 500).toBe(true)`. These are times on the page's clock:
  - `performance.now()` and `document.timeline.currentTime`;
  - any object's `timeStamp` or `startTime`, read from it or destructured;
  - a value worked out from one by arithmetic, including `+=`, by `Number`, `Math` or `??`, or by a choice with a time in either branch, through the variables in between. A variable counts as holding each value it's given, but those an assignment that certainly runs before the check has replaced: a statement of its own, in a block around the check.

A message that's empty, or only spaces, counts as none.

```ts
// ❌ Fails with "expected null not to be null"
await expect.poll(() => document.activeViewTransition).not.toBeNull();

// ✅ Says what wasn't seen, and each reason it may not have been
await expect
  .poll(() => document.activeViewTransition, {
    message:
      'No fade was seen: none started, or it had ended before the first look, as the machine was too slow.',
  })
  .not.toBeNull();

// ❌ Fails with "expected 512.4 to be less than 500"
expect(performance.now() - redeemedAt).toBeLessThan(HOLD_MS);

// ✅ Says why
expect(
  performance.now() - redeemedAt,
  'The tap came after the hold had ended: the machine was too slow.',
).toBeLessThan(HOLD_MS);
```

To fix one, name what never happened and each cause it could have. Name the machine only when a slow one could fail the check. Don't restate the assertion.

### What it doesn't report

- **An `expect.poll` against a value,** as `.toBe(120)` or `.toStrictEqual([])`, whose failure shows what the test waited for and what it got.
- **Which of two events, or of two animations, came first,** as `expect(fade.startTime).toBeLessThan(slide.startTime)`, for two `timeStamp`s or two `startTime`s as they came. That checks an order, not how long something took. An event's time against an animation's start is reported.
- **Whether an event or an animation has a time at all,** as `expect(slide.startTime).toBeGreaterThan(0)`. A difference or a sum checked against `0`, such as `until - performance.now()`, is reported.
- **A yes or no it can't tell from the matcher,** as a polled `toHaveBeenCalled()`, or a time among other conditions, as `expect(shown && performance.now() < until).toBe(true)`.
- **Whether a message says anything useful.** It reports only one that's missing or empty.
- **Options it can't read,** such as `expect.poll(sliding, waiting)` or `{ ...waiting }`, which may hold a message.
- **A time it can't follow:** one a function returns or is given, one kept in an object's property or an array, or one read another way, as `Date.now()` or an animation's own `currentTime`.
- **A comparison kept in a variable,** as `const inTime = performance.now() < until; expect(inTime).toBe(true)`.
- **A test that depends on time with no time in what it checks,** such as a tap it expects ignored because it comes within 500 ms.
- **Other retries and assertions,** such as `expect.element`, `vi.waitFor`, `expect.soft` and `assert`.

### What it reports that isn't a timing check

- **A variable that held a time,** and holds something else by the check, when the rule can't tell which: it was given the other value in a branch, a loop or another function, or it's given a time only after the check. Use a variable for each.

## Tests

- **[`motion.test.ts`](motion.test.ts)** runs each case of every rule through oxlint's `RuleTester`.
- **[`motion.property.test.ts`](motion.property.test.ts)** writes random test files for each rule, from a small grammar that knows which lines the rule must report:
  - for `motion/no-wait`, motion test files: waits the documents allow, waits built from a timer, a frame or a promise, and look-alikes;
  - for `motion/no-real-time`, browser test and helper files: simulated waits, waits on real time or real motion, and look-alikes;
  - for `motion/no-raw-touch`, commands that send a touch and ones that don't, sent and only named;
  - for `motion/no-tight-window`, a test with a window, and actions and look-alikes before, inside and after it;
  - for `motion/named-timing`, checks of times and other values, through arithmetic and variables, with each kind of matcher, named and not.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the files each rule is on for.

## Changing this document

The reasons for the rules, and the options not taken, are in [motion.meta.md](motion.meta.md). Read it only when changing or questioning them.
