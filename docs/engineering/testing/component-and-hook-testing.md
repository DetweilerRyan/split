# Component and hook testing

## What this kind of test is

A test of a React component or hook, in Vitest's `browser` project, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) in testing conventions describes it. Its file is `<module>.browser.test.ts` or `<module>.browser.test.tsx`, beside the module it covers.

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
  - **A container's composition root,** its `.root.tsx`, gets no browser test of its own: only the end-to-end tests run it.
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
- **Rely on the browser project's setup file for the app's stylesheet,** which runs before every test, so visibility reflects the real styles. Don't import the stylesheet in a test.
- **Interact with `userEvent` from `vitest/browser`.** Don't add `@testing-library/user-event`, and don't dispatch DOM events by hand.
- **Assert with `await expect.element(locator)`.** It retries until the assertion passes or times out, so don't add waits, sleeps or retry loops of your own. [Testing motion](#testing-motion) allows one exception.
- **Keep actions, such as clicks, outside the assertion.**
- **Assert absence with `await expect.element(locator).not.toBeInTheDocument()`.**
- **Don't wrap calls in React's `act`.** `vitest-browser-react` wraps rendering in `act`, and `expect.element` retries until React has updated. The one exception is the `act` that `renderHook` returns, which you use to call a hook's own functions.
- **Test a hook through the component that uses it.** Use `renderHook` from `vitest-browser-react` instead only in one of these cases:
  - the hook is complex enough that a component would obscure it;
  - several components share it;
  - it belongs to a container, as above.
- **Tests run through the React Compiler,** as the app build does. Don't remove the compiler from `vitest.config.ts`; a test of that config fails if a component stops being compiled.

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written.

When a test file fails to import, with "Failed to fetch dynamically imported module":

- **Look for `[browser test server]` lines in the output before rerunning.** There's one for each request the test server answered with an error, cut off, or didn't answer.
- **Open an issue with those lines,** and with what else was running at the time. A 504 for a file under `node_modules/.vite/` means a dependency cache changed under the run.

### Testing motion

[React](../react.md#motion) says how motion is written, and [Layout and motion](../../user-experience/layout-and-motion.md#animation) says which motion to use. These rules say how to test it.

- **Test motion in a real browser, in a component or hook test, by asking the page which animations it plays.** Read them from `document.getAnimations()`.
  - It returns CSS animations and transitions, and a view transition's animations on its pseudo-elements.
  - No event announces a view transition's animations, so read the page at every frame.
- **Record what a change plays over a fixed window, started before the change.** A view transition starts a few frames after the change, so one look can miss it.
  - **This window is the one exception to [Writing one](#writing-one)'s ban on waits, sleeps and retry loops of your own.**
  - **Make the window long enough for any animation the change could play to start and finish.**
  - **Never sleep before asserting on the page's state.** Await the animations, as below.
- **Check which animations play by name, and their duration and easing against the tokens.** Read each token from the page's computed style, so the test follows the stylesheet.
  - **Compare a `linear()` easing by its stops' outputs.** The browser may write in where each stop falls. This holds while the tokens' stops are evenly spaced, as they are.

  ```ts
  // ✅ What the change played, recorded over a window started before it, against the tokens
  const played = animationsWithin(SETTLES_MS);
  await removeCoupon('10% off');
  const [slide] = moves(await played);
  expect(slide?.duration).toBe(millisecondsOf('--duration-spring-default-spatial'));
  expect(stopsOf(slide?.easing ?? '')).toStrictEqual(
    stopsOf(tokenOf('--ease-spring-default-spatial')),
  );

  // ❌ Sleeps, then checks only where the coupon ended up
  await removeCoupon('10% off');
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(couponTop()).toBe(120);
  ```

- **Test that a view transition starts, or doesn't, for each kind of change the component handles.** React starts one only for a Transition, a Suspense reveal or `useDeferredValue`.
  - **Check that nothing plays where nothing should move,** with `expect(await played).toStrictEqual([])`.

  ```ts
  // ✅ One test for each kind of change
  it('slides the coupons below up when another phone removes one', async () => {});
  it("changes a coupon's amount in place, playing nothing", async () => {});

  // ❌ One test, for the one change built to animate
  it('animates the coupon list', async () => {});
  ```

- **Seek to a frame mid-animation: pause each animation and set its `currentTime`.** Fake clocks don't drive CSS animations or view transitions, and a sleep lands on a different frame each run.

  ```ts
  // ✅ The slide, held at its middle
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = Number(animation.effect?.getTiming().duration) / 2;
  }

  // ❌ Hopes the slide is halfway after 200 ms
  await new Promise((resolve) => setTimeout(resolve, 200));
  ```

- **Wait for animations to finish before asserting on what they leave, not for time to pass.** Await each animation's `finished`, or poll until none is running. An assertion made while a change plays sees a valid in-between state, and flakes.

  ```ts
  // ✅ Waits for what plays
  await expect
    .poll(() => document.getAnimations().filter(({ playState }) => playState === 'running'))
    .toStrictEqual([]);

  // ❌ Waits for a guess at how long it plays
  await new Promise((resolve) => setTimeout(resolve, 1000));
  ```

- **When a review finds a bug that shows only mid-animation, or the owner asks, show the owner a seeked screenshot of it.** The owner looks at it; no test compares it.
  - List each under the pull request's Verification.
  - Keep them out of the repository, as [Verifying work](../../delivery/verifying-work.md#running-the-checks) says.
  - Wrong: a test that compares that screenshot's pixels with a stored image of the frame.
- **Compare pixels in a test only to check that one thing stays drawn over another as it moves.**
  - Take a screenshot before the change.
  - Pause the animations once the movement has started, and take another.
  - Take both in the same run.
  - Compare the two at chosen points on a solid area of the thing that stays drawn, never against a stored baseline.
  - Wrong: comparing the whole screenshot, or a whole region, to check that a bar is "drawn over" the list.
- **Never loosen a screenshot comparison's threshold to stop it flaking.** Find what moved, and seek or wait for it.
  - Wrong: raising a comparison's `threshold` or allowed different pixels until the flaky test passes.
- **Freeze the animations in a screenshot that isn't about motion, with `page.screenshot({ animations: 'disabled' })`.** By default a screenshot lets them play. Don't emulate reduced motion to keep it still.
- **Test reduced motion on its own, with `commands.emulateReducedMotion(true)`.** Turn it off in `onTestFinished`. Check each animation's duration and easing under it, against the tokens.

  ```ts
  // ✅ The fade under reduced motion, against its token
  await commands.emulateReducedMotion(true);
  onTestFinished(() => commands.emulateReducedMotion(false));
  const played = animationsWithin(SETTLES_MS);
  await addCoupon('10% off');
  const fade = (await played).find(({ name }) => name === 'coupon-fade-in');
  expect(fade?.duration).toBe(millisecondsOf('--duration-spring-fast-effects'));

  // ❌ Checks only that the coupon shows in the end
  await expect.element(screen.getByText('10% off')).toBeVisible();
  ```

- **Keep real durations in every test.** Zeroing every duration, in a setup file or a test's stylesheet, hides a timing regression.
  - Wrong: `*, ::view-transition-group(*) { animation-duration: 0s !important; }` in the browser project's setup.
- **Use the helpers in `app/r/[room]/_room-view/usePeopleInPlace.testing.ts`, which the examples above use, for a list `usePeopleInPlace` lays out.**
- **When a test of motion elsewhere needs them, move the helpers it needs to a test module both can import,** in the same change. Update the rule above with its path.

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [component-and-hook-testing.meta.md](component-and-hook-testing.meta.md). Read it only when changing or questioning a rule here.
