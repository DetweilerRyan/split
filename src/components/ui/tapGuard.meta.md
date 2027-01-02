# `tapGuard`: reasons and sources

Why [the tap guard](tapGuard.readme.md) is built as it is. Read this only when changing or questioning it. Each source is marked by kind, as [the principles' sidecar](../../../docs/user-experience/design-principles.meta.md) marks them. The rules it keeps, and their sources, are in [Layout and motion's sidecar](../../../docs/user-experience/layout-and-motion.meta.md#when-a-control-takes-a-tap).

## Where it came from

- **The owner decided the rules on [#441](https://github.com/DetweilerRyan/split/issues/441),** in a Claude Code session on 2026-12-16. **(house choice)**
- **The spike, [#442](https://github.com/DetweilerRyan/split/issues/442), compared ways to build it.** Its write-up is [on #442](https://github.com/DetweilerRyan/split/issues/442#issuecomment-7780915704), and its prototype is draft [#444](https://github.com/DetweilerRyan/split/pull/444). **(evidence)**, from tests that passed in Chromium and WebKit.
- **[#441](https://github.com/DetweilerRyan/split/issues/441) and [#440](https://github.com/DetweilerRyan/split/issues/440) were built together,** since the spike showed that one piece, a leaving layer covering what's under it, fixes both. **(house choice)**

## One deep module

- **The owner asked for one on 2026-12-16, while it was being built:** "make sure that what is being built is well abstracted and doesn't leak throughout the code. it should be a deep module" ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781696459)). **(house choice)**
- **So its interface is one function, `installTapGuard`, and what it reads on the page.** A root installs it; a component [marks a layer](page-layer/README.md) at most. `whenTakesTaps` is a query for what taps in a story. **(house choice)**
- **The timings are inside it, not passed in.** [Composition roots](../../../docs/engineering/composition-roots.md#configuration-config) passes a duration a root could set differently. These are the rules the guard exists to keep, so they're invariants of its own logic. A test takes them from the requirement. **(house choice)**
- **The toast's pass-through is the guard's, through the `notice` marker.** The spike timed it in `useToast`, with a state and a timer. That put the 500 ms in a component. **(house choice)**
- **A press style skips a held control through the stylesheet's `active:` variant,** keyed on the attribute the guard sets. The spike proposed a variant of its own, which every press style would have had to remember. Redefining `active:` covers each one, the ones written later included. **(house choice)**
- **The backdrop counts as a control with no marker.** A tap reaches the nearest control, or else the nearest dialog. The spike marked the sheet's scrim with `data-tap-target`. **(house choice)**
- **Not taken: one hook per layer,** which each layer would call. A data attribute needs no code in the layer. **(house choice)**

## Settled since when

- **It reads positions.** The spike found observers blind to a moved box, and events alone missing a row another phone's change pushed. Positions caught every case it tried. **(evidence)**, from the spike's tests.
- **A change to the page is read at once, in the mutation observer's callback,** as well as at each frame while anything moves. On 2026-12-16 a test failed in WebKit without it: the first scroll of a sheet closing ran before the next frame. The guard then stamped what the sheet uncovered with the wrong time. **(evidence)**, from that test.
- **A control animating opacity, a transform or its size hasn't appeared yet.** A colour change doesn't count. The property list is the spike's. **(house choice)**
- **Controls on the page when it starts are ready at once.** It starts after the room first renders. Holding those would hold the whole screen as it loads, which [Layout and motion](../../../docs/user-experience/layout-and-motion.md#animation) treats apart. **(house choice)**
- **A cover holds a control by box, not by the tapped point.** A row half under a sliding sheet waits. It errs towards waiting for the moment the slide lasts. **(house choice)**
- **A notice doesn't cover.** A toast over part of a row would otherwise hold the whole row for as long as it shows. **(house choice)**
- **An animation that never ends doesn't count,** from #451's review on 2026-12-16. A pulse would otherwise hold its controls for good, and keep the reads running every frame. **(house choice)**
- **The guard's own writes don't wake the reads,** from the same review: marking a held control, and letting taps through a notice, move nothing, and would otherwise read every control's box at once. **(house choice)**
- **Cost:** the spike measured 601 controls at about 1.1 ms a frame in Chromium and 0.7 ms in WebKit, headless on desktop. It reads nothing while nothing moves. **(evidence)**

## The person's own scroll

- **The owner chose "Exempt your own scroll" on 2026-12-16** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). **(house choice)**
- **250 ms with no scroll counts as stopped.** It's the spike's guess, kept as `SCROLL_STOPS_MS`, to tune. **(opinion)**
- **The same 250 ms times the whole rule, in `_tap-guard/ownScroll.ts`:** how soon after input a scroll must start, how long it may pause and carry on, and when it has stopped. Tune it with all three in mind. **(house choice)**
- **A scroll is the person's own when it scrolls what they steered within 250 ms before, or carries on such a scroll,** as a flick's momentum does. The spike counted only the first; a long flick's tail would then have waited. **(house choice)**
- **What they steered is the nearest element that can scroll, around where the wheel or the touch was, or what has focus for a key.** At first, on 2026-12-16, any wheel, finger move or scroll key made the next scroll anywhere the person's own. #451's review found a finger's jitter as it tapped an opener made the sheet's rise "own": its controls took a tap about 250 ms after it rose instead of 500 ms. **(evidence)**, from a motion test that fails with the first rule.
- **A touch counts once the browser takes it over to pan, with a `pointercancel`,** not at any `touchmove`, which a tap makes too. **(house choice)**
- **So does a pen's.** The pointers are named, `touch` and `pen`, rather than "not a mouse", so a pointer the browser can't name doesn't steer: the guard errs towards waiting. On 2026-12-22 it was checked with scripted `pointercancel` events in Chromium and WebKit, and with no real stylus. **(house choice)**
- **Space on a control, and any key in a field, steers nothing:** Space presses a button, and a field takes the keys. **(house choice)**
- **Only what the person's scroll moves is exempt.** A control outside what they scroll still counts its moves. **(house choice)**
- **A scroll of something inside what they steered isn't theirs, and nor does a scroll of the page move what's in a dialog,** from #451's re-check on 2026-12-16. The page holds every sheet, so a sheet a script or the keyboard opened as the person scrolled the page rose as part of their scroll, and its controls took a tap at once. **(evidence)**, from a motion test that fails in WebKit with the earlier rule.
- **It reads time from the scheduler passed in,** where the spike read `performance.now()`. A test on a fake clock then decides when the scroll stopped. **(house choice)**
- **A tap while the scroll goes on stops it and does nothing.** A phone's browser stops a flick at a touch, so the guard only stops the click. A wheel's smooth scroll carries on. **(opinion)**

## View transitions

- **The owner chose "Yes, hold all" on 2026-12-16** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). The spike found Chromium's boxes didn't show a row's move on a transition's first frame. **(house choice)**
- **After it ends, only what moved during it waits 500 ms more.** Moves count from the read before the transition was seen, since the page changes first. **(house choice)**

## What a closing sheet uncovers

- **Everything a closing sheet uncovers waits, by the owner's trial of (c),** which [Layout and motion's sidecar](../../../docs/user-experience/layout-and-motion.meta.md#when-a-control-takes-a-tap) records with the alternative, (b). (b) would need the room's remote changes passed in, and one flag per sheet. **(house choice)**
- **(c) falls out of the general rule with no code of its own.** Behind a modal dialog, a control can't be seen. Once the dialog closes, or its panel uncovers the control, it has appeared. **(house choice)**
- **Nothing a leaving sheet still covers takes a tap ([#440](https://github.com/DetweilerRyan/split/issues/440)).** A leaving sheet is inert, so the browser's hit test passes through it to the page. **(evidence)**, from a motion test that fails without the guard.

## In Storybook

- **Every story runs with it, so a story behaves as the room does.** **(house choice)**
  - **Option not taken:** turning it off in story tests, which would then show what the room doesn't.
- **The decorator installs it after the story's first render,** in an effect, as the room's root does. What a story shows at first takes a tap at once, as the room's first screen does, and a sheet that rises as it mounts still counts its rise as a move. Not taken: installing it in a loader, before the story renders, which would hold every control of every story for 500 ms. **(house choice)**
- **It uses `installTapGuard` and the app's real scheduler only,** so nothing of `_tap-guard/` reaches Storybook. **(house choice)**
- **The preview waits before each tap, in the `userEvent` it gives a story.** On 2027-01-02, with the guard on and nothing waiting, six stories failed: five tapped a control just shown, and one hovered the toast in its first 500 ms. With the preview waiting, every story passed, and Storybook's Interactions panel listed the same steps. **(evidence)** ([#562](https://github.com/DetweilerRyan/split/issues/562))
  - **Option not taken: each `play` awaiting `whenTakesTaps` itself.** Every author then has to know the guard is there, and which controls have just appeared.
  - **Option not taken: tapping, checking the outcome, and tapping again until it passes.** A tap the guard took, whose result showed late, was followed by a second that acted too, such as a menu opened and then closed.
  - **Cost:** a story's click does more than its name says, and each tap that needs no wait takes about two frames longer.
- **The wait is inside the step the Interactions panel records, through Storybook's own `instrument`.** Put around the step instead, it left the panel's "Go forward" disabled at each tap, in the four stories tried on 2027-01-02. Inside it, all four stepped to the end, two of which had stopped part way while each `play` waited. **(evidence)**
  - **Cost:** `instrument` comes from `storybook/internal/instrumenter`, which Storybook may change in any release. `package.json` pins an exact version, and the type check fails if it goes.
- **The wait asks the guard, through `whenTakesTaps`.** It's then as long as the guard's hold and no longer, a notice's pass-through included, and the guard's internals stay hidden. **(house choice)**
- **A wait ends in an error after 5 seconds.** A control behind an open dialog never takes a tap, and a story's test would otherwise say only that it ran out of time. **(house choice)**

## Turned off in the end-to-end tests

- **It's off there, since Playwright taps as soon as a control stops moving.** Most of its taps on a sheet would be ignored. On 2026-12-16 the scenarios' tasks tapped in about 22 places, many on a sheet that had just risen. **(house choice)** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886))
  - **Option not taken: a task that waits 500 ms after motion.** The spike put it at 10 to 30 seconds for the suite.
- **A build-time setting turns it off, `NEXT_PUBLIC_TAP_GUARD`,** so those tests' build differs from a deploy in that one way. **(house choice)**
  - **Option not taken: reading `navigator.webdriver` at run time,** which would turn it off for anyone's automation, silently.
- **A Vercel build refuses it `off`,** so a deploy can't ship without the guard. **(house choice)**

## Its hold, on a fake clock

- **An ordinary browser test moves its clock by hand.** "Ignored" and "taken 500 ms later" are then `advance(499)` and `advance(1)`, whatever the machine's speed. So the hold's exact length is checked there.
- **It awaits `settled()` before moving the clock on.** Without it, four of the spike's tests failed: the guard stamped a move when it saw it, after the clock had moved. **(evidence)** ([#442](https://github.com/DetweilerRyan/split/issues/442#issuecomment-7780915704))
- **It taps through `userEvent`, not a script's `click()`,** whose `detail` is 0. The guard lets that through, as a screen reader's.

## Its hold, on real time

- **A motion test runs it on real time,** so it shows what a person gets. **(house choice)** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781358327))
  - **Option not taken: a fake clock in a motion test.** It fits only an ordinary browser test.
- **Only the wheel test that checks the sheet scrolled is a motion test.** The other two turn the wheel with an event, and scroll at once. They check how the guard reads the person's own scroll, not how the browser scrolls.
- **A tap it should ignore is sent at once, after a check that it comes within the hold.** The guard is right to take a `userEvent.click` whose round trip outlasts the 500 ms. On 2026-12-18, beside 12 busy loops on 16 cores, four tests that tapped that way failed now and then, one of them 2 runs in 10. **(evidence)** ([#468](https://github.com/DetweilerRyan/split/issues/468))
- **A tap part way through a slide is sent from inside the page,** to what the browser hit-tests. `userEvent`'s round trip lets the slide end first ([#428](https://github.com/DetweilerRyan/split/issues/428)).
- **The hold is timed from a moment the guard can't have seen the control still before:**
  - after a sheet moves, the guard's own first reading after it;
  - after a view transition, the latest end of its animations on the page's clock, read before awaiting `finished`, since the guard holds what moved until at most a frame before that end;
  - otherwise, the start of the render or the key that showed the control.
- **Option not taken: timing from the rise's last scroll.** The guard can see the last move up to a frame before that scroll's event reaches the test. On 2026-12-18, under load, a correct guard took taps 499.9 ms after it in Chromium, and 482 ms in WebKit. **(evidence)**
- **Option not taken: timing from the scroll before the last.** A correct guard then came 17 to 47 ms past 500 on a quiet machine, so one that held that much less passed. On 2026-12-19 a hold of 480 ms passed every motion test in WebKit. **(evidence)** ([#479](https://github.com/DetweilerRyan/split/issues/479))
- **The test finds the guard's first reading by passing it the page's clock, wrapped to look at the page at each reading.** The guard reads its clock each time it looks at the page. Its interface doesn't promise that, so the test's comment says what to change if it stops.
  - **It leaves out the readings made as a scroll event is handled,** where the guard only notes the time. Counted, they made each frame of a rise look still once. The start then came up to about 140 ms early in loaded runs, on 2026-12-19. **(evidence)**
  - **It counts a move as the guard's rules do.** A rise that stalls on a busy machine and then creeps on can then fail no correct guard.
  - **Option not taken: the guard's own record of when it last saw a control move.** It would widen the interface for a test, and the clock already shows it.
- **The end is the first tap it takes, of taps about 4 ms apart from 60 ms before the hold ends.** None has to land at a set time, so lag alone can't fail a correct guard. On 2026-12-19 a correct guard took its first 500 to 509 ms after the start, in 3 quiet runs and 10 beside 24 busy loops, in both browsers. **(evidence)**
  - **A tap about 300 ms in comes first.** Without it, with each long wait made 90 ms late, a hold of 200 ms passed 28 of 32 runs. With it, none of 32. **(evidence)**
  - **Option not taken: one tap a frame before the hold ends.** A busy machine can miss that moment.
  - **Cost:** on a busier machine the taps can come later, and a shorter hold can pass.
- **A rise's test checks the hold's length too, not only an ignored tap.** With only a tap about 300 ms in, WebKit's test passed with a finger's move wrongly counted as the person's own scroll, on 2026-12-18. **(evidence)**
- **The hold has a ceiling, 300 ms past its end.** Without one, a guard that held twice as long passed.
- **The leaving-sheet test taps as the sheet is marked as leaving, before any frame of its slide.** The sheet is as inert then, so the tap goes to what's beneath it. On 2026-12-18, a tap at the first scroll that still covered the control found none in 1 of 20 loaded runs, in WebKit: the slide passed it between two frames. **(evidence)**
  - **It doesn't prove the guard reads a cover:** the control's own wait from the dialog closing holds the tap too. The closing-sheet test proves it. **(evidence)**, from breaking the cover check by hand.
  - **Option not taken: skipping it in WebKit,** which [testing conventions](../../../docs/engineering/testing/testing-conventions.md#which-browsers-the-tests-run-in) don't allow for this.
- **The closing-sheet test counts a control as uncovered once the whole of it is,** as the guard does. Counted from its middle, the guard took the tap about 100 ms later than the test expected. **(evidence)**
- **The "control by control" test holds the slide still.** Both controls' 500 ms run at once, and the first has to take a tap before the second's ends. On 2026-12-19, beside stress-ng's load in WebKit, the first took taps only 532 ms after the second's had started, in 1 of 36 tries. **(evidence)**

## A press

- **A second finger leaves a held press held,** from #451's review on 2026-12-16. At first any `pointerdown` ended the hold, so a second finger let the first one's click through. The hold now ends only with its own pointer's lift. **(evidence)**, from a test.

## Known limits

- **What counts as a control is a selector list.** A clickable element that isn't a button, a link, a field or one of the listed roles isn't guarded. [React](../../../docs/engineering/react.md#taps) asks for a control's element or role for that reason. **(house choice)**
- **A sync change inside what the person scrolls, while they scroll, counts as their own scroll.** **(house choice)**
- **A wheel that scrolls on past the end of what it's over, into what holds it, isn't the person's own scroll,** since that isn't what they steered. Such a scroll's controls wait as after a move. **(house choice)**
- **A toast stays above an iPhone's keyboard unverified,** as [Sheet's sidecar](Sheet.meta.md#known-limits) says of the sheet. **(house choice)**
