# `motion/*`: reasons

The reasons for [the `motion/*` rules](motion.readme.md). Read this only when changing or questioning them. `motion/no-wait`'s come first, then [`motion/no-real-time`'s](#motionno-real-time), then those of [the three rules about a busy machine](#a-busy-machine).

Each description of `motion/no-wait` and the repository's tests below is as [#406](https://github.com/DetweilerRyan/split/issues/406) left them on 2026-12-15.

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
- **Helpers by name and by module, until #472.** On #438, `sheetRises`, `atScrollWhere`, `animationsWithin` and `createScheduler` were each refused by name, and `usePeopleInPlace.testing.ts` and `animations.testing.ts` by path, since `usePeopleInPlace.testing.ts`'s `settled` shared a name with the tap guard's.
- **On [#472](https://github.com/DetweilerRyan/split/issues/472), on 2026-12-18, only `createScheduler` stayed refused by name,** and the module check went. Every helper in a `.testing` file then worked on simulated time too: `sheetRises` and `atScrollWhere` timed their limit on a scheduler the test passed, and the helpers that only worked on real time moved to `.motion.testing` files. rev-dep refuses an import of one of those outside a motion test, resolving `@/` and `../` as a path check here couldn't, so the module check would have been a second, weaker copy ([dependency direction's sidecar](../../docs/engineering/dependency-direction.meta.md)). `createScheduler` stays, since a browser test or a `.testing` helper that names it runs the app on the page's real clock.
- **On for `.testing` files, from #472,** carrying out the owner's rule that every helper there works on simulated and real time ([testing conventions' sidecar](../../docs/engineering/testing/testing-conventions.meta.md)). A `.testing` file is checked as a browser test is, since a browser test may import it. The override for `**/*.testing.*` comes before the motion files' one, so a helper's own motion test, `<module>.testing.motion.browser.test.tsx`, which both globs match, stays off. A later override turns it off for `**/*.motion.testing.*`, which may wait on real time. `motion/no-wait` stays off there: a motion helper is where a motion test's named waits are built, from timers, frames and promises, which that rule refuses. Checked on 2026-12-18: the config tests for each override failed with it removed.
- **More it reports, from the review of [#474](https://github.com/DetweilerRyan/split/pull/474), on 2026-12-18,** whose scratch `.testing.ts` files linted clean while waiting on real time: `animationsWithin`'s shape, a `requestAnimationFrame(look)` inside `look` with `performance.now()`; a `scrollend` wait; `userEvent.wheel`; and `clock.createScheduler(window)` through a namespace import. The coordinator's call was to refuse all but `performance.now()`:
  - **A frame asked for by the function it's in** counts as a frame after a frame, as a loop does, in a browser test too. Found by its declared name, or the variable that holds it.
  - **`createScheduler` through a namespace** counts as by name, everywhere.
  - **`scrollend` and `userEvent.wheel` only in helpers, behind the `helpers` option.** A browser test may still wait for the browser's own scrolling, which reduced motion doesn't stop, and #467 left `scrollend` there since an instant scroll sends one too. A helper both kinds of test import may not. On 2026-12-18 no browser test outside the motion files named either. An option, not a check of the file's name, so `.oxlintrc.json` says where it applies.
  - **`performance.now()` stays allowed,** since `scrollStarts` and `scrollEnds` read it to say when a scroll happened, which isn't a wait. The readme lists it, and the other gaps, under "What it doesn't report".
  - **`sheetRises` carries a line-level disable** for its `scrollend` listener. The issue kept it a helper of both kinds of time, and `Sheet.testing.browser.test.tsx` checked on 2026-12-18 that it resolves once a sheet has risen under reduced motion, in both browsers.
  - **Checked on 2026-12-18:** with the `helpers` option removed from `.oxlintrc.json`, the config test refusing a `scrollend` wait in a helper failed.
- **A frame in a function that calls itself, and an event named in a plain template literal,** from the re-check of #474 on 2026-12-18. `requestAnimationFrame(() => look())` inside `look` is the usual way to write a frame loop, and `await new Promise(requestAnimationFrame); if (…) return again(…)` the usual async one; neither passed the function itself. The coordinator asked to report a frame in any function that calls itself, if that didn't trip on the repository's code, which it didn't on 2026-12-18. A `` `scrollend` `` or `` `animationend` `` with nothing in it counts as the string. Checked on 2026-12-18: the new rule tests failed against the rule before the change.
- **The motion helpers' glob is `**/*.motion.testing.{ts,tsx}`,** from the same review: `**/*.motion.testing.*` also matched `Foo.motion.testing.browser.test.tsx`, a browser test of a motion helper on simulated time, which then went unchecked. Checked on 2026-12-18: with the loose glob, the config test that reports a wait in that file failed.
- **`retainedCache.testing.ts`'s `settled`** waited with `setTimeout(resolve, 0)` until #472, a task yield rather than time passing, which the rule couldn't tell from a sleep. On #472 it yields through a `MessageChannel` message instead, so the rule needs no exception there.
- **An `interval` on a retry is refused.** `Sheet.browser.test.tsx`'s `untilStill` polled every 200 ms until three reads matched, at least 400 ms a call, twice in most of its tests: most of that file's 60 s on 2026-12-18 ([#465](https://github.com/DetweilerRyan/split/issues/465)).
- **One disable comment, with its reason,** on 2026-12-18: `scheduler.browser.test.ts` tests the real scheduler over the real window's timers, a few milliseconds of them. No fake can stand in for what it tests, and a motion file's `motion/no-wait` would refuse its promises.
- **No exception for the tap guard.** #438's first draft kept one tap guard test in `tapGuard.browser.test.tsx`, timing the guard on a fake clock while a sheet slid away for real, with reduced motion turned off and two disable comments. The owner chose "Motion file, real time" in a Claude Code session on 2026-12-18 ([recorded](https://github.com/DetweilerRyan/split/pull/467#issuecomment-7830319718)). The test moved to `tapGuard.motion.browser.test.tsx` on real time, so both rules hold with no exception. Wrong: turning reduced motion off in a browser test, behind a disable comment, to time a drawer's real slide on a fake clock.
- **Its tests:** `motion.test.ts` runs its cases through `RuleTester`, `motion.property.test.ts` writes random browser test and helper files from a grammar, and `oxlintrc.real.test.ts` checks which files it's on for.
- **Gaps closed and left,** from #467's review on 2026-12-18. Closed, being a few lines each: a cast global object, as `(window as Window)`; an `interval` on `expect.element` and `vi.waitUntil`; `.animate().finished`; and an `on<event>` handler for an animation's event. Left, as the readme's "What it doesn't report" lists: an alias of `window`, a dynamic event name and a JSX handler, which need data flow or would refuse test components that only render.
- **Stories aren't linted for real time,** since the `storybook` project keeps full motion and real time, an exception the owner chose on #438. The record and its reason are in [testing conventions' sidecar](../../docs/engineering/testing/testing-conventions.meta.md).

### Options not taken

- **Refusing `new Promise` in browser tests too,** as `motion/no-wait` does. It would refuse a fake's answer settled by hand, which waits on nothing real.
- **Refusing `requestAnimationFrame`,** for the reason above.
- **Following a helper into the module that defines it.** The rule sees one file, as `motion/no-wait` does, so a wait inside a helper is the documents' to forbid.

## A busy machine

The reasons for `motion/no-raw-touch`, `motion/no-tight-window` and `motion/named-timing`. Each description of the rules and the repository's tests below is as [#483](https://github.com/DetweilerRyan/split/issues/483) left them on 2026-12-19.

- **Asked for on #483,** from the owner's question in a Claude Code session on 2026-12-18: "is there anything you've learned from 477 that can be documented or linted for so that we can avoid these flaky tests in the future". They refuse patterns behind [#475](https://github.com/DetweilerRyan/split/issues/475) and [#468](https://github.com/DetweilerRyan/split/issues/468), which [#477](https://github.com/DetweilerRyan/split/pull/477) fixed by hand.
- **They wouldn't have caught all of #468.** Its taps, sent through `userEvent.click` 300 ms after a rise and expected ignored, hold nothing that syntax can tell from any other tap and check. The rule tests keep that code among what isn't reported. `motion/named-timing` would have asked a message of the polls for a view transition beside them.

### `motion/no-raw-touch`

- **The cause of #475:** `cdp()` answers once Chromium has taken a touch, which can be before the page's passive listeners run, so `clock.advance(150)` could come before the lift it timed from.
- **Touch commands only,** not every `Input.dispatch*`, as #483 first asked. Research recorded on #483 on 2026-12-18 read [Chromium's `input_handler.cc`](https://chromium.googlesource.com/chromium/src.git/+/HEAD/content/browser/devtools/protocol/input_handler.cc): a mouse or key event's answer waits for the renderer's acknowledgement, while a touch's comes from the touch emulator, which can be sooner. No DevTools command waits for the page to handle a touch, so the helpers listen in the page.
- **Any object's `send`,** not only `cdp()`'s, since a command's name says enough, and a session kept in a variable is then caught too.
- **What it found on 2026-12-19:** three sends in two motion files. Two, a press and a lift in `JoiningScreen.people-in-place.motion.browser.test.tsx`, had #475's race, and go through the finger helpers now. The third was the sheet's `drag`, in `Sheet.motion.browser.test.tsx`, which moved to `Sheet.motion.testing.ts` unchanged: the browser scrolls for a drag, and sends the page no more of its touches once it does, so there's nothing to wait for.
- **Motion tests only, as #483 asked.** On 2026-12-19, `tapGuard.browser.test.tsx`, a browser test, sent a touch drag through `cdp()` in three calls, and then polled for the scroll it made.

### `motion/no-tight-window`

- **The cause of #475's second test:** a 600 ms window started before a `userEvent.click`, whose round trip could use the window up on a busy machine.
- **Precedent.** Waiting a fixed time for something asynchronous was 45% of the flaky tests in [Luo et al., FSE 2014](https://mir.cs.illinois.edu/lamyaa/publications/fse14.pdf), and [eslint-plugin-playwright](https://github.com/mskelton/eslint-plugin-playwright)'s `no-wait-for-timeout` lints the same idea, as recorded on #483 on 2026-12-18.
- **Only an action the file awaits between the window's start and its first `await`.** Most windows are around a render or a store's change, which happens in the page. On 2026-12-19 the motion files started 32 windows, and it reported one: `ParticipantCards.motion.browser.test.tsx`'s tap in a sheet, expected to play nothing. A busy machine could have passed it by using the window up. It now records from before the tap, and over a window that starts after it.
- **`vitest/browser`'s exports, followed from the import,** so a test's own `page` isn't taken for it.
- **`commands` isn't among them,** though it's a round trip too: #483 named three, and on 2026-12-19 no test awaited one inside a window.

### `motion/named-timing`

- **Why a message:** #477's fixes made a slow machine fail with "the machine was too slow", where it had failed with numbers that could as well have been the app's fault.
- **A rule of our own,** since Vitest takes a message on both [`expect.poll` and `expect`](https://vitest.dev/api/expect), and neither eslint-plugin-vitest nor eslint-plugin-playwright requires one, as recorded on #483 on 2026-12-18.
- **Not every `expect.poll`, as #483 asked: narrowed by the session,** after running it over the repository on 2026-12-19.
  - Asked of every poll, it reported 24 of the 26 in motion files, all of them correct.
  - Fifteen compared with a value, as `.toBe(bensTop)`. There, the failure and the test's name already said what never happened, so a message would only have said it again. #475's own failing check, `expect.poll(gapsLeft).toBe(0)`, was one of this kind. A message there couldn't have named its cause, a touch the page hadn't handled yet, which `motion/no-raw-touch` refuses.
  - Nine had a threshold or a yes or no, which fails with "expected false to be true" or the like. Four of them watched for movement a busy machine can miss. These nine got messages.
- **Times on the page's clock, followed through variables.** It reported three checks, all in `tapGuard.motion.browser.test.tsx`'s closing-sheet test, each on a variable or a difference of two. They got messages. None needed a disable comment.
- **Not through a function's result or an object's property,** which would take a guess at what the function gives back. A count of what was drawn since a time isn't a time.
- **Option not taken: every threshold in a motion test.** It would report checks of places and counts, as `expect(slides.length).toBeGreaterThan(0)`, which no clock decides.

### Checked

On 2026-12-19, each of 27 breaks made in the three rules by hand, such as a command left out, a window's end ignored or variables not followed, failed both `motion.test.ts` and `motion.property.test.ts`.
