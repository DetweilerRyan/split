# `motion/no-wait`: reasons

The reasons for [`motion/no-wait` and `motion/no-real-time`](motion.readme.md). Read this only when changing or questioning them. [`motion/no-real-time`'s](#motionno-real-time) are last.

Each description of the rule and the repository's tests below is as [#406](https://github.com/DetweilerRyan/split/issues/406) left them on 2026-12-15.

## Design

- **Asked for on #406,** which #402 filed for the owner's choice there: "a lint rule scoped to motion files", as [motion testing's sidecar](../../docs/engineering/testing/motion-testing.meta.md) records. #406 required a rule that refuses a wait outside the exceptions in [component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one).
- **It refuses how a wait is built, not what it waits for.** A wait the documents allow, such as for a scroll to end, and one they don't, such as a sleep, can both be a `new Promise`. So the rule refuses the building blocks, timers, frames and hand-built promises, in a motion file, and a wait the documents allow lives in a helper that names it. On 2026-12-15, the motion files built two promises, each waiting for a `scroll` event. #406's session moved them into `scrollStarts()`, beside `scrollEnds()` in `usePeopleInPlace.testing.ts`.
- **Vitest's retrying assertions are allowed, and `vi.waitUntil` isn't.** `expect.element`, `expect.poll` and `vi.waitFor` are the assertions [component and hook testing](../../docs/engineering/testing/component-and-hook-testing.md#writing-one) asks for. `vi.waitUntil` retries too, but asserts nothing, so no document allows it; #409's review found the first version allowed it. On 2026-12-15, no test in the repository used it. On 2026-12-15, `RoomBar.motion.browser.test.tsx` used `vi.waitFor` with a 100 ms timeout to check the faces change at once.
- **A timer counts wherever it's named,** called or not, so `const sleep = setTimeout` and `new Promise(requestAnimationFrame)` are refused too. It follows the global through oxlint's scope analysis, as [`vi/by-name`](vi.meta.md) does, so a local of the same name isn't.
- **`requestAnimationFrame` counts as a timer.** A frame is time passing, and the number of frames a change takes differs from run to run. The recording window reads every frame, inside `animationsWithin`, a helper.
- **Waits it misses,** found by #409's review on 2026-12-15 and listed in the readme: `new globalThis.Promise`, a timer destructured from `window` or read through `document.defaultView`, and the browser's `scheduler`. The session's call was to list them rather than catch them: each needs a longer chain of syntax followed, and `scheduler` is also the name the repository's tests give a fake scheduler.
- **Syntax only,** as the repository's other plugins are, so it needs no type information.
- **A local JS plugin,** beside the repository's others, so it needs no new dependency.
- **`motion.property.test.ts` checks it against a grammar of motion test files,** as [`vi/by-name`](vi.meta.md)'s does. Breaking two of the rule's decisions by hand made it fail, each time with a minimal counterexample: a timer read from any object, not only the global one, and `new Promise` left out.
- **Its config tests live in `oxlintrc.real.test.ts`,** since an override's globs match paths relative to the config, as for [`render/no-parse`](render.meta.md).

## Options not taken

- **Allowing a `new Promise` whose executor only listens for `scroll` or `scrollend`.** The two motion tests that built one could then stay as they were, but the rule would need a list of allowed shapes that grows with each new event. A helper names the wait once, and the rule stays a list of what's refused.
- **`no-restricted-globals` in the motion files' override.** It can refuse the timers, but not `new Promise` without refusing `Promise.all` too. An override's options also replace the top level's, so it would have to repeat the list of globals that `.oxlintrc.json` already restricts below the composition roots.
- **A second rule, for reading an animation's duration without the token helpers.** #406 left it optional, and the session's call on #406 was to leave it out, since on 2026-12-15 it couldn't be checked reliably:
  - syntax can't tell a duration from another number;
  - three motion tests compared a duration with a literal on purpose: the joining screen's `toBeLessThanOrEqual(150)`, the ceiling [Layout and motion](../../docs/user-experience/layout-and-motion.md#animation) gives an effect under reduced motion; its `toStrictEqual([0])` for a slide reduced motion zeroes; and the invite card's `'0.3s'`, from the component's Tailwind class, not a token;
  - #406 moved the invite card's test without changing its body, so a disable comment there wasn't an option.

## `motion/no-real-time`

Each description of the rule and the repository's tests below is as [#438](https://github.com/DetweilerRyan/split/issues/438) left them on 2026-12-18.

- **Asked for on #438,** from the owner's direction of 2026-12-18, given in a Claude Code session and recorded on the issue: "only the motion tests should have real animations and use real time". The issue asked for lint to "refuse real-time waits (`setTimeout`, `sheetRises()` on a real clock, `waitFor` on animation end) outside motion files", if it can.
- **A rule beside `motion/no-wait`, in the same plugin.** Both are about what a browser test waits for, and share its scope analysis for timers. It's on for every browser test, and the motion files' override turns it off, since oxlint's overrides apply in order.
- **It refuses what waits, not how a wait is built.** Unlike in a motion test, a browser test builds promises for good reasons, such as a fake fetch's answer the test settles by hand (`Promise.withResolvers` in `useExchangeRate.browser.test.ts`, on 2026-12-18). So it refuses the timers, the helpers and the events that wait on real time or motion, by name.
- **`requestAnimationFrame` isn't refused,** unlike in `motion/no-wait`. On a fake clock, a frame is the page rendering, not time passing in the app. On 2026-12-18, `RoomView.browser.test.tsx` waited one frame after moving the toast's fake scheduler on, so React had rendered the clear before the test checked the message was still shown.
  - **But a frame in a loop is refused,** from #467's review on 2026-12-18: frame after frame, until something holds, is time passing, a real-time wait by another name.
- **Animations are refused only when waited on:** awaited themselves or through a `Promise.all`, or their `finished` read. From #467's review on 2026-12-18: under reduced motion `getAnimations()` is empty and `activeViewTransition` null, so reading them in an assertion waits for nothing. The first version refused any read; the second any read under an `await`, which caught `await expect(document.getAnimations()).toStrictEqual([])`.
- **Helpers by name and by module.** `sheetRises`, `atScrollWhere`, `animationsWithin` and `createScheduler` are each refused by name. `usePeopleInPlace.testing.ts` names its waits `settled`, `scrollEnds` and `scrollStarts`, and `settled` is also the tap guard's, which a test reads from `guardTaps`, not imports. So its module is refused, with `animations.testing.ts`'s; on 2026-12-18 only motion tests and `JoiningScreen.testing.tsx` imported either.
- **An `interval` on a retry is refused.** `Sheet.browser.test.tsx`'s `untilStill` polled every 200 ms until three reads matched, at least 400 ms a call, twice in most of its tests: most of that file's 60 s on 2026-12-18 ([#465](https://github.com/DetweilerRyan/split/issues/465)).
- **One disable comment, with its reason,** on 2026-12-18: `scheduler.browser.test.ts` tests the real scheduler over the real window's timers, a few milliseconds of them. No fake can stand in for what it tests, and a motion file's `motion/no-wait` would refuse its promises.
- **No exception for the tap guard.** #438's first draft kept one tap guard test in `tapGuard.browser.test.tsx`, timing the guard on a fake clock while a sheet slid away for real, with reduced motion turned off and two disable comments. The owner chose "Motion file, real time" in a Claude Code session on 2026-12-18 ([recorded](https://github.com/DetweilerRyan/split/pull/467#issuecomment-7830319718)). The test moved to `tapGuard.motion.browser.test.tsx` on real time, so both rules hold with no exception. Wrong: turning reduced motion off in a browser test, behind a disable comment, to time a drawer's real slide on a fake clock.
- **Its tests:** `motion.test.ts` runs its cases through `RuleTester`, `motion.property.test.ts` writes random browser test files from a grammar, and `oxlintrc.real.test.ts` checks which files it's on for.
- **Gaps closed and left,** from #467's review on 2026-12-18. Closed, being a few lines each: a cast global object, as `(window as Window)`; an `interval` on `expect.element` and `vi.waitUntil`; `.animate().finished`; and an `on<event>` handler for an animation's event. Left, as the readme's "What it doesn't report" lists: an alias of `window`, a dynamic event name and a JSX handler, which need data flow or would refuse test components that only render.
- **Stories aren't linted for real time,** since the `storybook` project keeps full motion and real time, an exception the owner chose on #438. The record and its reason are in [testing conventions' sidecar](../../docs/engineering/testing/testing-conventions.meta.md).

### Options not taken

- **Refusing `new Promise` in browser tests too,** as `motion/no-wait` does. It would refuse a fake's answer settled by hand, which waits on nothing real.
- **Refusing `requestAnimationFrame`,** for the reason above.
- **Following a helper into the module that defines it.** The rule sees one file, as `motion/no-wait` does, so a wait inside a helper is the documents' to forbid.
