# `motion/no-wait`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that refuses the waits a [motion test](../../docs/engineering/testing/motion-testing.md) builds for itself. [Component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one) bans waits of a test's own, apart from the exceptions it lists, and this rule refuses what can be told from syntax. It follows globals through oxlint's scope analysis, so it needs no type information.

The plugin is one file, [`motion.ts`](motion.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads it as a JS plugin, and turns the rule on for motion files only: `**/*.motion.browser.test.ts` and `**/*.motion.browser.test.tsx`.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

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

## What it allows

- **Vitest's retrying assertions:** `expect.element`, `expect.poll` and `vi.waitFor`.
- **Awaiting what the page gives:** an animation's `finished`, `document.activeViewTransition?.finished`, and `Promise.all` or `Promise.resolve`.
- **A call to a helper,** such as `animationsWithin`, `settled()`, `scrollStarts()` or `scrollEnds()`.
- **A fake scheduler's time,** such as `wait(149)` or `scheduler.advance(1)`, which a test moves by hand.
- **A name that isn't the global:** another object's method or key, such as a fake's `clock.setTimeout` or `{ setTimeout: 1 }`, a local that shadows a timer or `Promise`, and `Promise` as a type.

## What it doesn't report

A clean run doesn't prove a motion test makes only the waits the documents allow. The rule doesn't report:

- **A wait inside a helper,** such as one in a `.testing.ts` file, since it sees only the file it checks. The documents' rules hold there too.
- **A retry used to wait rather than to assert,** such as `expect.poll(() => true)`, which syntax can't tell from an assertion.
- **A loop of your own,** such as `while (!done()) await userEvent.tab()`, which syntax can't tell from a loop that does work.
- **An action inside an assertion's callback,** such as pausing animations inside `expect.poll`. [Component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one) keeps actions outside the assertion.
- **A timer or a promise reached another way,** which still waits:
  - `new globalThis.Promise(…)`, or `Promise` read from `window` or `self`;
  - a timer destructured from the global object, as `const { setTimeout } = window`;
  - a timer read through another path to the window, as `document.defaultView.setTimeout`;
  - the browser's global `scheduler`, as `scheduler.postTask(f, { delay: 100 })` or `scheduler.yield()`. The rule can't tell it from a fake scheduler a test names `scheduler`, as the repository's tests do.
- **A wait in any other test,** since `.oxlintrc.json` turns it on for motion files only.

## Tests

- **[`motion.test.ts`](motion.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`motion.property.test.ts`](motion.property.test.ts)** writes random motion test files from a small grammar that knows which lines the rule must report: waits the documents allow, waits built from a timer, a frame or a promise, and look-alikes.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the files the rule is on for.

## Changing this document

The reasons for the rule, and the options not taken, are in [motion.meta.md](motion.meta.md). Read it only when changing or questioning the rule.
