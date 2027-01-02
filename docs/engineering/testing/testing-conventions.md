# Testing conventions

## What these conventions cover

Every test in this repository follows these rules, whatever its kind. They cover:

- what a test checks;
- what a test costs;
- which project a test belongs in;
- what a test may touch;
- how a test replaces a dependency;
- fixing a bug.

A test that fakes a child component, store or service also follows [Collaboration testing conventions](collaboration-testing-conventions.md). So does a test of code whose job is wiring other tested code. Most kinds of test also have their own document in the [testing index](README.md). It says how these rules apply to that kind, and adds its own. [`AGENTS.md`'s definition of done](../../../AGENTS.md#definition-of-done) gives the command that runs the tests.

## What a test checks

- **Make the test use the code the way it's really used.** Prefer a test that exercises several units together over one that isolates a single function. Two kinds of code are exceptions:
  - logic with no collaborators, such as a loyalty-points calculation, which a test may isolate;
  - code whose job is wiring collaborators that have tests of their own, which [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) covers.
- **Make assertions specific.** Assert the exact thing the test's user sees or relies on, not just that something came back:
  - the whole value;
  - the full message;
  - an element, by what a person reads on it.

  Each kind's own document shows an example for its tests.

- **Find elements as a user would.** First find an element by its role with its accessible name (`getByRole`). When no role fits, try these in order:
  1. its label: Vitest's `getByLabelText`, or Playwright's `getByLabel`;
  2. its placeholder (`getByPlaceholder`);
  3. its text (`getByText`);
  4. its alt text (`getByAltText`);
  5. its title (`getByTitle`).

  Use a test id (`getByTestId`) only when none of these can find it. Never find an element by CSS, with `getByCSS` or `container.querySelector`. When no role finds an element, check whether the component lacks an accessible name or role, and fix the component.

- **Name each test after the one behaviour it pins down.**
- **Take a test's expected values from the requirement.** Don't run the code and paste its output.
- **Nest a test's callbacks as its structure needs,** within the depth [`.oxlintrc.json`](../../../.oxlintrc.json) allows.

## What a test costs

- **When you propose a test, say what each run of it costs before you say what it covers.** The cost is:
  - the time it adds to a run;
  - what it needs running, such as a server;
  - what can't run while it does, such as another suite or a server a person has started.
- Wrong: proposing a test for what it would catch, and saying last that another suite couldn't run while it did.

## Which project a test belongs in

The app's tests use [Vitest](https://vitest.dev/), with eight [projects](https://vitest.dev/guide/projects) in [`vitest.config.ts`](../../../vitest.config.ts). A test's file name decides its project, except for `polyfill`, which reruns tests from `unit`, and `data-service`, which takes every test in `convex/`. `npm test` runs five of them. [Motion testing](motion-testing.md#running-them) says when to run `motion`, [Stories](../stories.md#running-them) when to run `storybook`, and [Service testing](service-testing.md#running-them) when to run `service`, which needs Docker. Only `unit`, `data-service` and `browser` count towards [CRAP's coverage](crap-testing-practices.md#where-findings-come-from).

Two kinds of test sit outside these projects:

- a journey through the whole running app is an [end-to-end test](end-to-end-testing.md);
- a test of the repository's own dev tools, or of the end-to-end tests' setup, is a [tooling test](tooling-testing.md).

| Project        | File name                                                                                                                                                          | Runs in                                                                                                               | Put here                                                                                                                                                                                                                                                                                        |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `browser`      | `<module>.browser.test.ts`, `<module>.browser.test.tsx`                                                                                                            | headless Chromium and WebKit, through Playwright, under reduced motion, on simulated time                             | every test of a React component or hook but a motion test, whose own rules are in [component and hook testing](component-and-hook-testing.md); and a test of code that only performs a browser API's effect, given the real API, whose rules are in [unit testing](unit-testing.md#writing-one) |
| `motion`       | `<module>.motion.browser.test.ts`, `<module>.motion.browser.test.tsx`; for the motion tests of a module's test helpers, `<module>.testing.motion.browser.test.tsx` | headless Chromium and WebKit, through Playwright, in the order [`vitest.config.ts`](../../../vitest.config.ts) sets   | a test that records, seeks or times animations, emulates reduced motion, or needs real motion or a real clock to check what it checks; its own rules are in [component and hook testing](component-and-hook-testing.md) and [motion testing](motion-testing.md)                                 |
| `real`         | `<module>.real.test.ts`, `<module>.real.property.test.ts`                                                                                                          | Node                                                                                                                  | a test that runs real programs or touches the file system; its own rules are in [real testing](real-testing.md)                                                                                                                                                                                 |
| `service`      | `<module>.service.test.ts`                                                                                                                                         | Node, against a local copy of the service                                                                             | a test of a module that calls a third-party service from the app's server; its own rules are in [service testing](service-testing.md)                                                                                                                                                           |
| `unit`         | `<module>.test.ts`, `<module>.test.tsx`                                                                                                                            | Node                                                                                                                  | everything else: logic with no React, such as math, seed codecs, stores and server code; its own rules are in [unit testing](unit-testing.md)                                                                                                                                                   |
| `polyfill`     | `<module>.test.ts` in a folder the project's `include` lists, also run by `unit`                                                                                   | Node, with temporal-polyfill's `Temporal`                                                                             | nothing of its own: it reruns those unit tests on the polyfill that iPhones load                                                                                                                                                                                                                |
| `data-service` | any `<module>.test.ts` in `convex/`                                                                                                                                | Vitest's `edge-runtime` environment, as [Convex](../convex.md#tests) says                                             | a test of the data service                                                                                                                                                                                                                                                                      |
| `storybook`    | `<Component>.stories.tsx`                                                                                                                                          | headless Chromium, through Playwright, with full motion, on real time; `motion/no-real-time` doesn't apply to stories | nothing of its own: it runs each story, with an axe check, as [Stories](../stories.md#running-them) says                                                                                                                                                                                        |
| none           | `<module>.motion.testing.ts`, `<module>.motion.testing.tsx`                                                                                                        | inside each motion test that imports it                                                                               | not a test: a helper that only works on real motion or real time, which only motion tests may import, as the bullets below say                                                                                                                                                                  |

- **A browser test runs under reduced motion, on simulated time.** `vitest.config.ts` turns reduced motion on for the `browser` project, so the app's own movement happens at once, and a test drives the app's timers through a [fake scheduler](#replacing-external-dependencies). Only a motion test plays motion, on real time. [`motion/no-real-time`](../../../scripts/lint/motion.readme.md) refuses what can be told from syntax.
  - **Move a test to its module's motion file when it needs real motion or time,** as [motion testing](motion-testing.md#when-to-write-one) says.
  - Wrong: `await drawerOpens()` before tapping a drawer's button in a `*.browser.test.tsx`. Under reduced motion the drawer is open at once.
  - **Stories are the exception:** the `storybook` project runs them with full motion, on real time, as the table says.
  - **A composition root's test is another exception,** when it meets the conditions in [Component and hook testing](component-and-hook-testing.md#how-the-conventions-apply).
- **An example test checks chosen inputs against expected outputs.** Every test file this section names is one, except a property test.
- **Name a [property test](property-testing.md) `<module>.property.test.ts`.** It runs in the project its module's other tests run in: `unit` for the app, `data-service` for `convex/`, `tooling-unit` for tooling.
- **Name a property test that runs a real program `<module>.real.property.test.ts`.** It runs in `real` for the app, and `tooling-real` for tooling. Keep its example tests in `<module>.real.test.ts`.
- **Make each test file a sidecar.** Put it beside the one module it covers, and name it after that module, with the suffix the table gives:
  - `<module>.ts` → `<module>.test.ts`;
  - `<Component>.tsx` → `<Component>.browser.test.tsx`.

  When tests for a second module creep into a file, move them to that module's sidecar.

- **Put a helper that tests or stories of one module share in `<module>.testing.ts`,** or `<module>.testing.tsx` for JSX, beside that module. Only Vitest tests (`.test.` files), [stories](../stories.md) and other `.testing` files may import it; [lint](../dependency-direction.md) refuses any other importer. Coverage and oxCrap leave it out, as they do tests. Keep a helper that one test file uses in that file.
  - **Make every helper in a `.testing` file work on simulated time and on real time,** so a browser test and a motion test can each use it without breaking its project's rules. Wait for what the page does, such as an element showing or an event, not for time to pass. [`motion/no-real-time`](../../../scripts/lint/motion.readme.md) refuses what can be told from syntax there, as in a browser test.
  - Wrong: a `drawerOpens()` in `Drawer.testing.tsx` that resolves after a 300 ms `setTimeout`. A browser test on a fake clock can't use it, and a motion test gets a guess at how long the drawer takes.
  - **Take the scheduler from the test that calls the helper,** for the app's timers and for any limit of the helper's own, and never make one in the helper. A browser test passes a fake. A motion test passes a fake or the page's real one, as [motion testing](motion-testing.md#writing-one) says.
  - Wrong: a `renderDrawer()` in `Drawer.testing.tsx` that makes a fake scheduler of its own, so no test can choose the clock its drawer runs on.
- **Put a helper that can only work on real motion or real time in `<module>.motion.testing.ts`,** or `<module>.motion.testing.tsx` for JSX, beside its module, as the table says. Only motion tests and other `.motion.testing` files may import it; [lint](../dependency-direction.md) refuses any other importer. Such a helper waits on the browser's own animation or scrolling, or for a window of real time.
  - Wrong: a `drawerScrollEnds()` that waits for the browser's own smooth scroll, in `Drawer.testing.tsx`, where a browser test under reduced motion may import it.
- **Test a module's helpers on real motion or real time in `<module>.testing.motion.browser.test.tsx`,** as the table says, whether they're in its `.testing` file or its `.motion.testing` file. Test them on simulated time in `<module>.testing.browser.test.tsx`.

- **Let setup install the browsers.** In a sandbox or the dev container, [`scripts/prepare-dependencies.sh`](../../../scripts/prepare-dependencies.sh) installs them. On another machine, run `npx playwright install --only-shell chromium webkit` and `sudo npx playwright install-deps chromium webkit` once before `npm test`.

## Which browsers the tests run in

- **`browser` and `motion` run each test file in Chromium and in WebKit,** as two instances of the project, `<project> (chromium)` and `<project> (webkit)`. `--project browser` runs both; `--project "browser (webkit)"` runs one.
- **Only the `browser` project's Chromium run counts towards [CRAP's coverage](crap-testing-practices.md#where-findings-come-from).** Vitest's V8 coverage reads only Chromium, so `npm test` runs its WebKit instance in its second pass, with coverage off.
- **`storybook` and the [end-to-end tests](end-to-end-testing.md) run in Chromium only.**
- **WebKit here is Playwright's Linux build, not Safari.** It catches bugs in WebKit's engine: its CSS, DOM and JavaScript. It doesn't catch what an iPhone does with its keyboard, scrolling or touch; [#394](https://github.com/DetweilerRyan/split/issues/394) tracks those.
- **Give input in a way both browsers take,** such as `userEvent`, a command in `vitest.config.ts`, or Playwright's own input. `cdp()`, the Chrome DevTools Protocol, works only in Chromium. Scroll with `userEvent.wheel`, not a `cdp()` scroll gesture.
- **In a motion test, don't lay out the page while it sends a `scroll` event when the test then relies on scroll anchoring,** such as a list keeping the reader's place. Code run straight after awaiting a promise a `scroll` listener resolves would do it. In WebKit, that turns the page's scroll anchoring off for good ([#416](https://github.com/DetweilerRyan/split/issues/416)). Wait for a scroll to start with `scrollStarts()` in `pageRest.page.testing.ts`, which resolves after the event. A test that must act at an exact scroll position, and doesn't rely on anchoring afterwards, may measure in a `scroll` listener, through `atScrollWhere` in `Sheet.testing.tsx`.
- **Skip a test in WebKit only when it can't run there as it is,** with `it.skipIf(server.browser === 'webkit')`, `server` from `vitest/browser`, and a comment beside it that says why:
  - **it needs what only `cdp()` gives:** a finger touched, held down or dragged, or the browser's accessibility tree. Put such a check in a test of its own, so the rest of what the test checks still runs in WebKit. When the finger is only how the test gets somewhere, scroll with the wheel or press with the mouse instead; when it's what the test checks, add a test that does the same with the wheel or the mouse, which runs in both;
  - **it compares pixels that need a `::view-transition-new` image drawn.** Read [motion testing's Screenshots and pixels](motion-testing.md#screenshots-and-pixels) before skipping one. Put such a comparison in a test of its own, so the rest of what the test checks still runs in WebKit;
  - **the app is wrong in WebKit.** File an issue, link it in the comment, and remove the skip with the fix.

  Never skip a test in WebKit because it's slow or flaky there; find out why, as for any failing test.

- **Don't compare what the two browsers write differently,** such as a currency's name from the browser's ICU data, or the decimal places of a serialized easing. Compare what the requirement says, as [What a test checks](#what-a-test-checks) asks.

## Tests stay offline

- **Never make a request to the internet from a test,** not even to a public endpoint. That rules out, among others:
  - Liveblocks;
  - the exchange-rate service;
  - the npm registry.

  The suite must pass with no network access. Setup downloads the browser, and the program that runs the data service; a test never does. A [service test](service-testing.md) reaches a local copy of its service, never the real one.

- **Run only local programs and temporary files in a `.real.test.ts` or `.real.property.test.ts`,** whichever project runs it. Use a temporary directory, and clean it up.
- **Set up every piece of state the test reads inside the test.** Never rely on files in the home folder, or on IndexedDB left by an earlier run. Clear `localStorage` before a test that reads it.

## Replacing external dependencies

- **Fake only what can't run in a test,** and fake it at the edge:
  - the network;
  - storage;
  - a third-party service.

  Run the app's own logic for real, such as its document model, its calculations and its validation. Never fake something just to make a test faster. The exceptions are the fakes that [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) allows.

- **Pass the dependency in,** as [Composition roots](../composition-roots.md#services-deps) says. A test can then hand it a plain fake object, with no mocking.

- **Passing in isn't inverting.** Taking a dependency as a parameter passes it in. The code inverts it only when it also meets [_core and shell_](../code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it)'s one-sentence definition of inverted.

  A [collaboration test](collaboration-testing-conventions.md#collaboration-and-contract-tests) needs the dependency inverted.

- **Name the dependency's type and its fake** as [Naming](../naming.md#a-dependencys-type) says.

- **Pass a fake; never replace a global.** Code below a composition root receives each global it uses, as [_core and shell_](../code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says. So the test passes a plain fake in its place.
  - **Never call `vi.stubGlobal`,** which `npm run lint` refuses. Vitest doesn't restore a stubbed global unless told to.
  - **Never assign to a global or its property, or spy on one,** such as `window.confirm`. Every module that names the global sees the change.
  - **Don't use fake timers, which replace the timer globals.** Pass a fake scheduler or clock, and advance it by hand. `npm run lint` refuses `vi.useFakeTimers`, except in a test under `convex/`, where [Convex](../convex.md#tests) says when to use them.
  - **Never call `vi.stubEnv`,** which `npm run lint` refuses. Pass the code the variables, or the value it needs, such as a time zone.
  - **Pass a fixed locale and time zone,** such as `'en-US'` and `'UTC'`, so the result doesn't depend on the machine's.
  - **Call `vi`'s methods as `vi.name`, with `vi` imported by that name.** The lint bans can't see a call through another name, so [`vi/by-name`](../../../scripts/lint/vi.readme.md) refuses one.
  - **Where a test can't avoid replacing a global, restore it in the same test,** with `onTestFinished`. Only a polyfill's own test should need to, since a polyfill's job is the global.
- **Test an adapter's factory by passing it a plain object** in place of the global's object. A fake `window`, for example, holds only the members the factory uses.

- **You may use `vi.fn()` when the test checks how something was called:** for a fake's methods, or for a callback the test passes in.
- **Use `vi.mock` only for a third-party module the code imports directly,** and can't reasonably take as a parameter.
- **Never mock React or its hooks.**
- **Never `vi.mock` the repository's own modules.** Test them for real. To fake a child component, store or service the code uses, follow [Collaboration testing conventions](collaboration-testing-conventions.md).

## Fixing a bug

1. **Write a test that reproduces the bug.**
2. **Run it against the unfixed code,** and confirm it fails for the reason you expect. If it passes, it doesn't reproduce the bug yet.
3. **Fix the code,** and watch the same test pass.

When you change what an existing test expects, give the reason in the pull request. [Submitting work](../../delivery/submitting-work.md#what-the-description-carries) says how to list it.

## Runs to make only by hand

These runs are tools, not steps of a change:

- a [mutation run](mutation-testing-practices.md#running-it);
- a [soak of a property](property-testing.md#soaking-a-property);
- a repeated or loaded run of one test, with [`npm run test:flaky`](motion-testing.md#measuring-how-often-one-fails).

- **Never make one from a hook, a check or CI, or as a routine step of a change.**
  - Wrong: a mutation run because a branch changes a scope it covers.
  - Wrong: a soak of each new property before it's committed.
  - Wrong: loaded runs of each motion test a pull request adds or changes.
- **Make one when you or the owner judge it worthwhile,** such as for a test seen to flake, or a rule whose tests you doubt.
- **When you make one, say in the pull request what it ran and what it found.**

## Kinds of test

Each kind of test follows the rules above, and its own document's:

- [Unit testing](unit-testing.md): the `unit` project's own rules.
- [Property testing](property-testing.md): how and when to write a property test.
- [Real testing](real-testing.md): the `real` project's own rules.
- [Component and hook testing](component-and-hook-testing.md): how to write a component or hook test.
- [Motion testing](motion-testing.md): how to test what a page animates, in a motion test's own file.
- [End-to-end testing](end-to-end-testing.md): how to write an end-to-end test.
- [Tooling testing](tooling-testing.md): how to test the repository's own dev tools, or the end-to-end tests' setup.

Every feature test also follows [Feature testing conventions](feature-testing-conventions.md): its scenarios, its Screenplay, and a deep module's feature contract.

## Changing this document

[testing-conventions.meta.md](testing-conventions.meta.md) holds the reasons for these conventions, their sources, and the options not taken. Read it only when you change or question a convention here.
