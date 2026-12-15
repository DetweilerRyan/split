# `motion/no-wait`: reasons

The reasons for [`motion/no-wait`](motion.readme.md). Read this only when changing or questioning the rule.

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
