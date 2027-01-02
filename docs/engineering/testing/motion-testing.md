# Motion testing

## What this kind of test is

A test that records, seeks or times the animations a page plays, emulates reduced motion, or needs real motion or a real clock to check what it checks, is a motion test. Its file is `<module>.motion.browser.test.tsx`, beside the module it covers, or `<module>.motion.browser.test.ts` when it holds no JSX. It runs in Vitest's `motion` project, in the order [`vitest.config.ts`](../../../vitest.config.ts) sets, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) in testing conventions describes it.

A motion test is a [component or hook test](component-and-hook-testing.md) too, and follows that document's rules as well as this one's. [React](../react.md#motion) says how motion is written, and [Layout and motion](../../user-experience/layout-and-motion.md#animation) says which motion to use.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with these for motion tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For an animation, check its name, and its duration and easing against the tokens ([Writing one](#writing-one) says how to read them):

  ```ts
  // ✅ Specific: the slide that played, against its tokens
  expect(slide?.duration).toBe(millisecondsOf('--duration-spring-default-spatial'));

  // ❌ Vague: something played
  expect(played.length).toBeGreaterThan(0);
  ```

## Rules of its own

### When to write one

- **Put each motion test in its module's motion file.** The technique decides, not the feature.
- **Put a test here when it needs real motion or time, though it records nothing.** The `browser` project runs under reduced motion, on simulated time, as [testing conventions](testing-conventions.md#which-project-a-test-belongs-in) says. A test belongs here when that would change what it checks:
  - **it acts or reads mid-movement,** such as a tap on the page while a sheet slides away;
  - **it relies on the browser's own animated scrolling,** after a key, the wheel or a finger, with the snapping that follows, which reduced motion doesn't stop;
  - **it times a real clock,** such as a helper's own timeout.
- **Keep a test that checks only the outcome in the module's other browser test.** Do so even when motion produces the outcome, such as a removed row that stays until a finger lifts, if it shows under reduced motion.
- **Checking only the outcome doesn't make a test a motion test.** Under reduced motion, the browser project's test has no animation to wait for: the outcome has shown once it's there.

  ```ts
  // ✅ In VoucherList.motion.browser.test.tsx: it records what the change plays
  it('fades out a voucher another phone redeems', async () => {
    const played = animationsWithin(SETTLES_MS);
    redeemElsewhere('SPRING10');
    expect((await played).map(({ name }) => name)).toStrictEqual(['voucher-fade-out']);
  });

  // ✅ In VoucherList.browser.test.tsx: it checks only where the vouchers end up
  it('keeps a redeemed voucher in place while a finger is down', async () => {});

  // ✅ In VoucherList.browser.test.tsx: under reduced motion, it checks only where the vouchers end up
  it('closes up over a redeemed voucher once the finger lifts', async () => {
    page.touched();
    redeemElsewhere('SPRING10');
    page.letGo();
    await expect.element(screen.getByText('SPRING10')).not.toBeInTheDocument();
    expect(voucherTop('AUTUMN5')).toBe(120);
  });

  // ❌ In VoucherList.browser.test.tsx: it records animations, so it belongs in the motion file
  it('slides the vouchers below up', async () => {
    const played = animationsWithin(SETTLES_MS);
  });

  // ❌ In VoucherList.motion.browser.test.tsx: it checks only the outcome, so it belongs in the other file
  it('keeps a redeemed voucher in place while a finger is down', async () => {});

  // ✅ In VoucherList.motion.browser.test.tsx: it taps mid-slide, which reduced motion would skip
  it('lets a tap through to the voucher below as the redeemed one slides away', async () => {});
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

### Writing one

- **Ask the page which animations it plays, through `document.getAnimations()`.**
  - It returns CSS animations and transitions, and a view transition's animations on its pseudo-elements.
  - No event announces a view transition's animations, so read the page at every frame.
- **When a test reads that list itself, read only the animations that haven't finished, or only those on the test's own element.** `document.getAnimations()` can still list one an earlier test in the file played: a finished animation that fills forwards stays in effect.
  - **Filter, rather than scope, when the test reads a view transition.** Its animations aren't on the test's element.
  - **Leave the recording helpers below unfiltered.** They keep finished animations on purpose, since one of 1 ms can finish between two frames.

  ```ts
  // ✅ Only what hasn't finished
  const playing = document.getAnimations().filter(({ playState }) => playState !== 'finished');

  // ✅ Only what's on the voucher this test rendered, and inside it
  const onVoucher = voucher.getAnimations({ subtree: true });

  // ❌ Can time from an animation an earlier test played
  const started = Math.min(...document.getAnimations().map(({ startTime }) => Number(startTime)));
  ```

- **Record what a change plays over a fixed window, started before the change.** One look can miss a view transition's animations, which start after the change, as [component and hook testing](component-and-hook-testing.md#writing-one) says.
  - **[Component and hook testing](component-and-hook-testing.md#writing-one) lists this window among the exceptions to its ban on waits of your own.**
  - **Make the window long enough for any animation the change could play to start and finish.**
  - **After the window, assert on the page without waiting again:** the window is long enough for what the change plays to finish.
  - **When the action that makes the change can outlast any window, record until the change has played instead,** as a `userEvent` tap's round trip can on a busy machine. Start `recordAnimations` before the action, wait for the change to show, then for `document.activeViewTransition?.finished`, and stop it.

  ```ts
  // ✅ From before the tap until its slide has played, however long the tap takes to land
  const recording = recordAnimations();
  await userEvent.click(screen.getByRole('heading', { name: 'Vouchers' }));
  await expect.element(screen.getByText('SPRING10')).not.toBeInTheDocument();
  await document.activeViewTransition?.finished;
  expect(moves(recording.stop())).toHaveLength(1);
  ```

  - **When nothing should play, nothing says when to stop.** Record from before the action, and on over a window that starts once it has landed:

  ```ts
  // ✅ Nothing from before the tap until a window after it
  const recording = recordAnimations();
  await userEvent.click(screen.getByRole('button', { name: 'Copy the code' }));
  expect(await animationsWithin(SETTLES_MS)).toStrictEqual([]);
  expect(recording.stop()).toStrictEqual([]);
  ```

- **Make only the waits [component and hook testing](component-and-hook-testing.md#writing-one) allows,** and the recording window above. [`motion/no-wait`](../../../scripts/lint/motion.readme.md) says which of the others `npm run lint` refuses in a motion file.
  - **Wait through a helper that names what it waits for,** such as a made-up `scrollStops()`. Wrong: `await new Promise((resolve) => document.addEventListener('scroll', resolve, { once: true }))` in the test.
- **Make a test fail by what the page did, not by how busy the machine was.** [`motion/no-raw-touch`, `motion/no-tight-window` and `motion/named-timing`](../../../scripts/lint/motion.readme.md) say what `npm run lint` refuses for this, and what to write instead.
- **Turn the wheel over an open sheet with `wheelOver`,** from [`Sheet.motion.testing.ts`](../../../src/components/ui/Sheet.motion.testing.ts), when the pointer last rested outside the element you turn it over. It rests on the opener after a tap that opened the sheet. Without `wheelOver`, the sheet can close by itself.
  - **You may use `userEvent.wheel` once the test has clicked that element, or something inside it,** such as a button in the content the wheel turns over. Wrong: clicking one row, then turning the wheel over another.
- **Read each token from the page's computed style,** so the test follows the stylesheet.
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

- **When a test needs a particular frame, seek to it: pause each animation and set its `currentTime`.** Fake clocks don't drive CSS animations or view transitions, and a sleep lands on a different frame each run.
  - **Resume or cancel what the test pauses before it ends.** A paused animation hasn't finished, so a later test's filter lets it through.

  ```ts
  // ✅ The slide, held at its middle, once it has started (component and hook testing says how to wait for that)
  const playing = document.getAnimations().filter(({ playState }) => playState !== 'finished');
  for (const animation of playing) {
    animation.pause();
    animation.currentTime = Number(animation.effect?.getTiming().duration) / 2;
  }
  // Resumes them however the test ends
  onTestFinished(() => playing.forEach((animation) => animation.play()));

  // ❌ Hopes the slide is halfway after 200 ms
  await new Promise((resolve) => setTimeout(resolve, 200));
  ```

- **When a real key or tap, or a change the test makes, must land mid-movement, hold the movement still until it has landed.** Its round trip, or the steps before it, can outlast the movement on a busy machine. Pause an animation, as above. To stop the browser's smooth scroll, scroll to a point part way at once, from inside the page, then scroll on once the test has acted.
  - **Keep the held scroll's `scrollend` from code that would take it for the movement's end,** until the movement has ended: an engine can send it after the test lets go.
  - **Read what must be true as the movement starts before you hold it,** such as what has focus. A real key or tap waits out a late change once the movement is held.
  - **Hold it through a helper,** such as `holdSheetMidSlide` in [`Sheet.motion.testing.ts`](../../../src/components/ui/Sheet.motion.testing.ts) for a sheet, or `holdTheScroll` in [`pageRest.motion.testing.ts`](../../../src/components/ui/page-rest/pageRest.motion.testing.ts) for the page.

  ```ts
  // ✅ The tap lands on a drawer still part way out, however long it takes
  const slide = holdDrawerMidSlide();
  await userEvent.click(close);
  // As the drawer started to leave: a late change would pass at the tap, which waits for it
  expect(await slide.held()).toStrictEqual({ pageInert: false });
  await userEvent.click(save);
  slide.letGo();

  // ❌ The drawer can have gone before the second tap lands
  await userEvent.click(close);
  await userEvent.click(save);
  ```

- **Hold the movement still, too, when the test acts from a `scroll` listener and needs it unfinished,** such as a tap on a control in a sheet still rising. A busy machine can draw so few frames of the movement that none comes where the test needs it, so the test then acts at rest and passes without checking what it says.
  - **Check, where the test acts, that the movement hasn't finished,** so a hold that stops working fails the test.
  - **Turn off what would move it on from where it's held,** such as scroll snapping, and turn it back on once the movement has ended.
  - **When the code under test watches the page for changes, change nothing on the page between the hold's jump and the act.** Make the hold's other changes, such as turning snapping off, before the movement starts. A change after the jump can let the code read the movement as already still.

  ```ts
  // ✅ Held three quarters of the way out, so the tap lands while the drawer still opens
  const opening = holdDrawerPartWay();
  const tapped = onFirstScrollWhere(drawerShows, () => ({
    moving: stillOpening(),
    hit: tapOn(save),
  }));
  await userEvent.click(menu);
  expect(await tapped).toStrictEqual({ moving: true, hit: save });
  opening.letGo();

  // ❌ On a busy machine the first scroll that shows the button can be the drawer's last
  const tapped = onFirstScrollWhere(drawerShows, () => tapOn(save));
  ```

- **Test reduced motion on its own, with `commands.emulateReducedMotion(true)`.** Turn it off in `onTestFinished`. Check each animation's duration under it.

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

- **Check that something changes at once by what played, not by a short `timeout:`.** Under load, a render can outlast the timeout with nothing animating.

  ```ts
  // ✅ "At once": the coupon's fade lasts a millisecond, and nothing else plays
  const played = animationsWithin(SETTLES_MS);
  await removeCoupon('10% off');
  expect((await played).map(({ name, duration }) => ({ name, duration }))).toStrictEqual([
    { name: 'coupon-fade-out', duration: 1 },
  ]);

  // ❌ "At once" as "within 100 ms", which a busy machine misses
  await removeCoupon('10% off');
  await vi.waitFor(() => expect(coupons()).toStrictEqual([]), { timeout: 100 });
  ```

- **Time a "no sooner than" check from the latest moment you know is before the code can have started counting.** An earlier one, such as the test's start, lets almost anything pass. The code can see a change up to a frame before its event reaches the test, so the event's own time is too late.
  - **When the test passes the code its clock, time from the code's own first reading of it after the change.** Pass a real clock that also looks at the page at each reading. No frame's gap is left between that moment and the code's.
  - **Leave out the readings the code makes without looking at the page,** such as one that only notes when an event came.
  - **Measure the margin:** how far past the limit a correct implementation comes, in each browser, on a quiet machine.
  - **State the margin in a comment on the check, with what it lets through.** An implementation that's short by less than the margin can still pass.

  ```ts
  // ✅ From the last scroll with the banner still over the voucher, before its 200 ms can start.
  // A correct voucher opens 210 to 230 ms after it, so one that waits only 175 ms can pass.
  expect(
    openedAt - lastCoveredAt,
    'The voucher opened sooner than 200 ms after the banner last covered it.',
  ).toBeGreaterThanOrEqual(200);

  // ❌ From the scroll that uncovered it, which the voucher can have seen a frame before the test
  expect(
    openedAt - uncoveredAt,
    'The voucher opened sooner than 200 ms after the scroll that uncovered it.',
  ).toBeGreaterThanOrEqual(200);
  ```

- **Move the app's own timers on a fake clock in a motion test, if the test needs to,** such as a notice that shows after 5 s, while animations play on real time. Pass the scheduler to each helper that takes one, as [testing conventions](testing-conventions.md#which-project-a-test-belongs-in) says. The tap guard is the exception, below.
  - Wrong: waiting 5 s of real time in a motion test for a notice that has no animation to check.
  - **Move the clock, or scroll, only once the page has handled the input before it.** `cdp()` answers once Chromium has taken a touch, which can be before the page's passive listeners have run, so a timer the touch starts may not exist yet when the clock moves. Send a finger's touches through a helper that waits for the page to handle each, as `putAFingerOn`, `wiggleTheFinger` and `liftTheFinger` in [`pageRest.page.testing.ts`](../../../src/components/ui/page-rest/pageRest.page.testing.ts) do.
  - Wrong: `await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })`, then `clock.advance(150)`.
- **Run the app's tap guard on real time in a motion test,** with `guardTaps(createScheduler(window))` from [`tapGuard.testing.ts`](../../../src/components/ui/tapGuard.testing.ts). A motion test shows what a person gets.
  - Wrong: `guardTaps(fakeScheduler())` in a motion test, moving the clock on past the 500 ms by hand.
  - **Send a tap the guard should ignore at once, and first check it comes within the hold.** Press and click what the browser hit-tests at the control's middle. Time the hold from the kind of moment a "no sooner than" check uses, above. A busy machine then fails at that check, naming why, rather than letting the tap through by chance. `userEvent`'s round trip can outlast the 500 ms on a busy machine.
  - Wrong: `await userEvent.click(confirm)` 300 ms after a sheet rose, then expecting the guard to have ignored it.
  - **Check how long the guard holds by tapping until it takes a tap.** Start just before the hold ends, and tap every few milliseconds. Expect the first tap taken no sooner than 500 ms after the guard's own first reading of the clock, as above. Expect it no later than a ceiling that leaves room for a busy machine's lag.
  - **Before those taps, send one about 300 ms into the hold that the guard should ignore,** as above. A busy machine can start the last taps too late to see a hold that's far too short.
  - Wrong: timing the hold with `whenTakesTaps`, which also waits for two still frames, so a hold that much short passes.
  - **Check the hold's exact length in an ordinary browser test,** as [component and hook testing](component-and-hook-testing.md#writing-one) says of the fake scheduler.
- **Keep real durations in every test.** Zeroing every duration, in a setup file or a test's stylesheet, hides a timing regression.
  - Wrong: `*, ::view-transition-group(*) { animation-duration: 0s !important; }` in the browser project's setup.
- **Record what a change plays with `animationsWithin`, or `recordAnimations`, from `src/utils/animations.motion.testing.ts`.** The examples' other helpers are made up, in its style.
  - **It records each CSS animation and CSS transition,** a transition by the property it moves, such as `opacity`. It doesn't record an animation a script starts with `element.animate`. So `expect(await played).toStrictEqual([])` checks that no CSS animation or transition played.
  - **A hover or focus transition counts too,** such as one on a button the test has just tapped, so `toStrictEqual([])` fails on it as on any other.
  - **Given an element, it records only on that element and inside it.** Pass the part the test is about when something outside it may play, such as a hover where the pointer was left by an earlier file. A recording narrowed to an element misses a view transition's animations, so don't narrow a test of one.
- **For a list drawn from `useDeferredUntilRest`, test what [its readme](../../../src/components/ui/deferred-until-rest/README.md#in-a-test) says,** with the helpers it names.
- **When a test of motion elsewhere needs them, move the helpers it needs to a test module both can import,** in the same change: a `.motion.testing` module for a helper that only works on real motion or real time, as [testing conventions](testing-conventions.md#which-project-a-test-belongs-in) says. Update the rule above with its path.

### Screenshots and pixels

- **When a review finds a bug that shows only mid-animation, or the owner asks, show the owner a seeked screenshot of it.** The owner looks at it; no test compares it.
  - List each under the pull request's Verification.
  - Keep them out of the repository, as [Verifying work](../../delivery/verifying-work.md#running-the-checks) says.
  - Wrong: a test that compares that screenshot's pixels with a stored image of the frame.
- **Compare pixels in a test only to check that one thing stays drawn over another as it moves.**
  - Take a screenshot before the change.
  - Pause the animations once the movement has started, and take another. Any frame mid-movement will do, so there's no need to seek.
  - Take both in the same run.
  - Compare the two at chosen points on a solid area of the thing that stays drawn, never against a stored baseline.
  - Wrong: comparing the whole screenshot, or a whole region, to check that a bar is "drawn over" the list.
- **Skip in WebKit a pixel comparison that needs a `::view-transition-new` image drawn.** Playwright's Linux WebKit leaves those images out of its screenshots.
  - Say so in the skip's comment, as [testing conventions](testing-conventions.md#which-browsers-the-tests-run-in) asks.
- **Never loosen a screenshot comparison's threshold to stop it flaking.** Find what moved, and seek or wait for it.
  - Wrong: raising a comparison's `threshold` or allowed different pixels until the flaky test passes.
- **Freeze the animations in a screenshot that isn't about motion, with `page.screenshot({ animations: 'disabled' })`.** By default a screenshot lets them play. Don't emulate reduced motion to keep it still.

### Running them

`npm test` and the Stop hook run no motion test. The [definition of done](../../../AGENTS.md#definition-of-done) runs the first of these commands:

| Command                       | What it runs, in both browsers                                                                  |
| :---------------------------- | :---------------------------------------------------------------------------------------------- |
| `npm run test:motion:changed` | The motion tests this branch could affect, uncommitted changes included. With none, it says so. |
| `npm run test:motion`         | Every motion test, or only the files you name after `--`.                                       |

- **Don't run either in the middle of a change.** They're slow.
- **While you write or fix a motion test, run its file alone:** `npm run test:motion -- <file>`.
- **When a change could move something in a motion test it didn't choose, name that test yourself.** It chooses each motion test that loads a changed file. But a change to code in `src/domain/`, `src/services/`, `src/sync/` or `src/utils/` chooses none, except to a test helper or the scheduler. [Its script](../../../scripts/motion-tests.ts) lists the files that run them all.
- **Say in the pull request which motion tests ran,** or that the command chose none.
- Wrong: running every motion test for a change that can't affect motion.

[CI](../ci.md) says which of them it runs.

### Measuring how often one fails

`npm run test:flaky` is one of the [runs to make only by hand](testing-conventions.md#runs-to-make-only-by-hand). **Measure a few tests with it, never the whole suite.**

It runs one test file again and again, first on a quiet machine, then beside [stress-ng](https://github.com/ColinIanKing/stress-ng)'s load. It counts each test's failures in each browser. [Its header comment](../../../scripts/test-flaky/test-flaky.ts) lists its options.

```bash
npm run test:flaky -- src/vouchers/VoucherList.motion.browser.test.tsx
```

Given a test's name, it makes several tries of that test alone in each run, and counts the tries. A try takes a fraction of a run of the file, so it shows a rare failure far sooner.

```bash
npm run test:flaky -- src/vouchers/VoucherList.motion.browser.test.tsx --test "slides the vouchers below up"
```

- **Measure with it, not with a load of your own.** Wrong: hand-written loops of busy processes, whose load differs each time and which can outlive the run.
- **Don't call a test robust under load without measuring it.** You may leave the question open.
- **When you measure a fix, measure the file before and after it, with the same options.** Use `--compare-main` when `origin/main` still has the flake, after `git fetch origin main`.
- **Name the test with `--test` when only one test is in question,** such as to find why it fails, or to show a fix works.
- **Measure the whole file when a failure may need the tests before it,** or when you don't know which test fails. A test alone starts in a fresh document, with nothing from its neighbours.
- **Make sure the test clears what a try can leave for the next,** which the header comment lists, such as `localStorage`. Wrong: reading tries that fail only after a first one passed as flakes, without checking what the first left.
- **Make loaded runs in the sandbox,** the only place stress-ng is installed. `--loaded 0` measures without load anywhere.
- **Run no other tests on the machine while it measures.** When sessions share the machine, run every test command under one lock, such as `flock <lock file> npm run test:flaky -- <file>`.
- **Report its table, with the counts.** Wrong: "passes under load", or a percentage with no number of runs.
- **Read no failures as "fails no more often than", not "never fails".** The summary gives the rate its runs leave open. Make more loaded runs when that rate is too high to settle the question.
- **Check which runs a named test's failed tries fell in.** Tries that fail together in one run are weaker evidence than as many spread over the runs. Make more runs, rather than more tries in each, when they do.
- **Don't read a small difference between two counts as a change.** Wrong: calling a fix proven by 0 of 10 after 2 of 10.

### When one fails

- **[When one fails](component-and-hook-testing.md#when-one-fails) in component and hook testing applies as written,** a flaking test included.
- **When one flakes, find the cause and fix it.** You may [measure how often](#measuring-how-often-one-fails) it fails, before and after.

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [motion-testing.meta.md](motion-testing.meta.md). Read it only when changing or questioning a rule here.
