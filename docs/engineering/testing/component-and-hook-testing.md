# Component and hook testing

## What this kind of test is

A test of a React component or hook, in Vitest's `browser` project, or `motion` for a motion test, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) in testing conventions describes it. Its file is `<module>.browser.test.ts` or `<module>.browser.test.tsx`, beside the module it covers.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with these for component and hook tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a component, the button by its accessible name, or the full message:

  ```ts
  // ✅ Specific: the message the user reads
  await expect.element(screen.getByText('Add a guest to this booking.')).toBeVisible();

  // ❌ Vague: some element with a class is on the page
  expect(screen.container.querySelector('.hint')).not.toBeNull();
  ```

- **A container component's slots are its collaborators,** as [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) describes. [When a collaboration test earns its cost](collaboration-testing-conventions.md#when-a-collaboration-test-earns-its-cost) says when a component is worth making one. [Containers](../react.md#containers) in React says how a container is written.
  - **A container's composition root,** its `.root.tsx`, gets a browser test of its own only for wiring the end-to-end tests' build turns off. The end-to-end tests run the rest of it.
    - **Leave that wiring off in every end-to-end build, and test it only here.** Wrong: turning it back on for one scenario, or adding a second end-to-end build that has it on.
    - **Render the real root in it, and check what the wiring does for a person.** Wrong: checking that the root called the wiring's function.
    - **Keep it in the `browser` project only when nothing it checks depends on how long something takes.** The root makes the app's real scheduler, so the test can't pass a fake one. When something it checks does depend on that, make it a motion test.
    - **When the wiring acts on something that moves, play an animation from the test that outlasts the test.** Reduced motion doesn't stop such an animation, so this needs no motion test. Wrong: tapping a control soon after it appears, and counting on the tap to come within 500 ms.
  - **Its collaboration test** passes render functions of fakes. It checks which props each slot is called with, and which handler its callback reaches.
  - **A React context a slot's real component reads** is part of what the component relies on. The type checker can't see it, so the component's contract tests cover it.
- **A container's hooks are collaborators it can't take as parameters,** as [Containers](../react.md#containers) says. So a container calls its real hooks, and they run for real in its collaboration test. That test sees a hook's work only through:
  - the props a slot is called with;
  - the calls a fake service, or the fakes under a real one, receive.

  So each custom hook the container calls from its folder gets a test of its own, with `renderHook`.

- **A container's store and services run for real in its test where they can,** as [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) says. [Containers](../react.md#containers) says how a container takes them.

## Rules of its own

### When to write one

[What a test checks](testing-conventions.md#what-a-test-checks) in testing conventions says when a function is worth testing on its own. When a hook gets a `renderHook` test of its own is in [Writing one](#writing-one).

### Writing one

Use [`vitest-browser-react`](https://github.com/vitest-community/vitest-browser-react) and Vitest's browser API, `vitest/browser`.

A test of a component looks like this:

```tsx
const onJoin = vi.fn();
const screen = await render(<JoinForm onJoin={onJoin} />);
await userEvent.fill(screen.getByRole('textbox', { name: 'Your name' }), 'Ana');
await userEvent.click(screen.getByRole('button', { name: 'Join' }));
expect(onJoin).toHaveBeenCalledExactlyOnceWith('Ana');
await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveValue('');
```

- **Check what a user can see and do.** A component has two users: the person using the app, and the developer rendering it. So a component test works only through the component's props and its rendered output. Don't assert on state, internal functions, how many times something rendered, or CSS classes.
- **A component's callback props are part of what it shows its developer user.** You may check that `onSelect` was called with the chosen id. Don't check which internal function ran.
- **Render with `render` from `vitest-browser-react`, and await it.** Cleanup is automatic.
- **Render a component that reads a context a root provides inside that context's provider,** given a fake. Its hook throws without one, as [Browser APIs](../react.md#browser-apis) says.
- **Await `renderHook`, and each `rerender`, `unmount` and `cleanup`, too.** They return promises, as does the `act` that `renderHook` returns.
- **Give a test that needs a fresh page a file of its own,** named `<Component>.<topic>.browser.test.tsx`. Vitest runs a file's tests in one page, so a page's state, such as user activation, carries from test to test. Cleanup doesn't reset it.
- **Rely on the browser project's setup file for the app's stylesheet and fonts,** which it loads before every test. Visibility then reflects the real styles, and text measures in the app's fonts. Don't import the stylesheet or the fonts in a test.
- **Interact with `userEvent` from `vitest/browser`.** Don't add `@testing-library/user-event`, and don't dispatch DOM events by hand.
- **Assert with `await expect.element(locator)`.** It retries until the assertion passes or times out, so don't add waits, sleeps or retry loops of your own.
  - **For a value no locator reaches,** such as where an element sits, assert with `expect.poll` or `vi.waitFor`, which retry the same way.
  - **Three exceptions:** waiting for animations to start or to finish, in a motion test, and for a scroll to start or to end, both below, and [Motion testing](motion-testing.md#writing-one)'s recording window.
- **Run a browser test under reduced motion, on simulated time,** as [testing conventions](testing-conventions.md#which-project-a-test-belongs-in) says. The project turns reduced motion on, so the app's movement, such as a sheet's rise, has happened once its outcome shows. Wait for nothing more.
  - **A test that needs real motion or time is a motion test.** Move it to the module's motion file, as [Motion testing](motion-testing.md#when-to-write-one) says.
  - **Don't turn reduced motion off in a browser test.** Wrong: turning reduced motion off in `Drawer.browser.test.tsx`, then waiting for the drawer to open.
- **In a motion test, wait for animations to start or to finish, not for time to pass.**
  - **During a view transition, measure the live page without waiting.** Its layout is already final; only the transition's snapshots move.
  - **Wait for the change's animations to finish before checking what the person sees or taps.** That covers:
    - pixels;
    - a tap or hit-test at a point, which goes to the transition's overlay during a view transition;
    - an element's own style or position, from a CSS animation or transition on the element itself, not on a view transition's pseudo-elements;
    - code that runs once the animations end.
  - **Start the wait once the change has shown,** such as after `expect.element` sees its outcome. React may not have started the view transition before then.
  - **Wait for a view transition to end with `document.activeViewTransition`, then for running animations.** The page changes a task or more before the transition's animations exist, so a poll of running animations alone can pass too early.
  - **Wait for the named animation to start when the test needs one running,** such as to pause or seek it.

  ```ts
  // ✅ Once the change shows, waits for the transition, then for anything else, to finish
  await expect.element(screen.getByText('SPRING10')).not.toBeInTheDocument();
  await expect.poll(() => document.activeViewTransition).toBeNull();
  await expect
    .poll(() => document.getAnimations().filter(({ playState }) => playState === 'running'))
    .toStrictEqual([]);

  // ✅ Once the change shows, waits for the slide to start, to pause it. The list's view
  // transition plays `voucher-slide` on `::view-transition-group(.voucher)`, set in its stylesheet.
  await expect.element(screen.getByText('SPRING10')).not.toBeInTheDocument();
  await expect
    .poll(() =>
      document
        .getAnimations()
        .some(
          (animation) =>
            animation instanceof CSSAnimation &&
            animation.animationName === 'voucher-slide' &&
            animation.playState !== 'finished',
        ),
    )
    .toBe(true);

  // ❌ Polls straight after the change, which can pass before anything plays
  redeemElsewhere('SPRING10');
  await expect
    .poll(() => document.getAnimations().filter(({ playState }) => playState === 'running'))
    .toStrictEqual([]);

  // ❌ Waits for a guess at how long it plays
  await new Promise((resolve) => setTimeout(resolve, 1000));
  ```

- **Wait for a scroll to start or to end with its event, not for time to pass,** when the test needs the page to have scrolled, or to have stopped: `scroll` as it starts, and `scrollend` once it ends.
  - **Start listening before you await the action that scrolls,** so the event can't fire first. The page fires both at a frame, never within the call that scrolls.
  - **Wait through a helper that names the event,** such as a `scrollStops()` that resolves at the next `scrollend`.

  ```ts
  // ✅ Listens before the change that scrolls the page, then waits for the scroll to end
  const stopped = scrollStops(); // made up: resolves at the page's next `scrollend`
  await openList('Vouchers');
  await stopped;

  // ❌ Waits for a guess at how long the scroll takes
  await openList('Vouchers');
  await new Promise((resolve) => setTimeout(resolve, 500));
  ```

- **Drive the app's tap guard on a fake scheduler in a test of this kind,** with `guardTaps(clock)` from [`tapGuard.testing.ts`](../../../src/components/ui/tapGuard.testing.ts). [Motion testing](motion-testing.md#writing-one) runs it on real time instead.
  - **In a composition root's test, use the guard the root installs,** as [How the conventions apply](#how-the-conventions-apply) says.
  - **Await the guard's `settled()` before moving the clock on,** so it has seen every change first. Otherwise a control can look newer than it is.
  - **Tap with `userEvent`,** which waits for the control to stop moving, then lands while the fake clock says it's too soon.
  - **Check the guard's hold to the millisecond:** a tap ignored at 499 ms and taken at 500.
- **Keep actions, such as clicks, outside the assertion.** Pausing animations is an action too: wait for them to start, then pause them after the wait.
- **Assert absence with `await expect.element(locator).not.toBeInTheDocument()`.**
- **Don't wrap calls in React's `act`.** `vitest-browser-react` wraps rendering in `act`, and `expect.element` retries until React has updated. The one exception is the `act` that `renderHook` returns, which you use to call a hook's own functions.
- **Test a hook through the component that uses it.** Use `renderHook` from `vitest-browser-react` instead only in one of these cases:
  - the hook is complex enough that a component would obscure it;
  - several components share it;
  - it belongs to a container, as above.
- **Tests run through the React Compiler,** as the app build does. Don't remove the compiler from `vitest.config.ts`; a test of that config fails if a component stops being compiled.

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written.

When a test flakes, look for an assertion made while a change plays. Wait for the animations first, as [Writing one](#writing-one) says.

When a test file fails to import, with "Failed to fetch dynamically imported module":

- **Look for `[browser test server]` lines in the output before rerunning.** There's one for each request the test server answered with an error, cut off, or didn't answer.
- **Open an issue with those lines,** and with what else was running at the time. A 504 for a file under `node_modules/.vite/` means a dependency cache changed under the run.

### Testing motion

Follow [Motion testing](motion-testing.md) for a motion test.

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [component-and-hook-testing.meta.md](component-and-hook-testing.meta.md). Read it only when changing or questioning a rule here.
