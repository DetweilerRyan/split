# `tapGuard`: reasons and sources

Why [the tap guard](tapGuard.readme.md) is built as it is. Read this only when changing or questioning it. Each source is marked by kind, as [the principles' sidecar](../../../docs/user-experience/design-principles.meta.md) marks them. The rules it keeps, and their sources, are in [Layout and motion's sidecar](../../../docs/user-experience/layout-and-motion.meta.md#when-a-control-takes-a-tap).

## Where it came from

- **The owner decided the rules on [#441](https://github.com/DetweilerRyan/split/issues/441),** in a Claude Code session on 2026-12-16. **(house choice)**
- **The spike, [#442](https://github.com/DetweilerRyan/split/issues/442), compared ways to build it.** Its write-up is [on #442](https://github.com/DetweilerRyan/split/issues/442#issuecomment-7780915704), and its prototype is draft [#444](https://github.com/DetweilerRyan/split/pull/444). **(evidence)**, from tests that passed in Chromium and WebKit.
- **[#441](https://github.com/DetweilerRyan/split/issues/441) and [#440](https://github.com/DetweilerRyan/split/issues/440) were built together,** since the spike showed that one piece, a leaving layer covering what's under it, fixes both. **(house choice)**

## One deep module

- **The owner asked for one on 2026-12-16, while it was being built:** "make sure that what is being built is well abstracted and doesn't leak throughout the code. it should be a deep module" ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781696459)). **(house choice)**
- **So its interface is one function, `installTapGuard`, and one marker, `data-tap-layer`.** A root installs it; a component marks a layer at most. **(house choice)**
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
- **Cost:** the spike measured 601 controls at about 1.1 ms a frame in Chromium and 0.7 ms in WebKit, headless on desktop. It reads nothing while nothing moves. **(evidence)**

## The person's own scroll

- **The owner chose "Exempt your own scroll" on 2026-12-16** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). **(house choice)**
- **250 ms with no scroll counts as stopped.** It's the spike's guess, kept as `SCROLL_STOPS_MS`, to tune. **(opinion)**
- **A scroll is the person's own when they steered it within 250 ms before, or it carries on one that was,** as a flick's momentum does. The spike counted only the first; a long flick's tail would then have waited. **(house choice)**
- **It reads time from the scheduler passed in,** where the spike read `performance.now()`. A test on a fake clock then decides when the scroll stopped. **(house choice)**
- **A tap while the scroll goes on stops it and does nothing.** A phone's browser stops a flick at a touch, so the guard only stops the click. A wheel's smooth scroll carries on. **(opinion)**

## View transitions

- **The owner chose "Yes, hold all" on 2026-12-16** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). The spike found Chromium's boxes didn't show a row's move on a transition's first frame. **(house choice)**
- **After it ends, only what moved during it waits 500 ms more.** Moves count from the read before the transition was seen, since the page changes first. **(house choice)**

## What a closing sheet uncovers

- **The owner chose (c) as a trial on 2026-12-16:** "tentativly go with C for a tiral period. we may change it for b later" ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). Everything it uncovers waits 500 ms. **(house choice)**
- **The alternative to revisit is (b):** instant, unless another phone changed the room while the sheet was up. It would need the room's remote changes passed in, and one flag per sheet. **(house choice)**
- **(c) falls out of the general rule with no code of its own.** Behind a modal dialog, a control can't be seen. Once the dialog closes, or its panel uncovers the control, it has appeared. **(house choice)**
- **Nothing a leaving sheet still covers takes a tap ([#440](https://github.com/DetweilerRyan/split/issues/440)).** A leaving sheet is inert, so the browser's hit test passes through it to the page. **(evidence)**, from a motion test that fails without the guard.

## Turned off in the end-to-end tests

- **The owner chose "Turn the guard off in e2e" on 2026-12-16** ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). Playwright taps as soon as a control stops moving, so most of its taps on a sheet would be ignored. **(house choice)**
- **A build-time setting, `NEXT_PUBLIC_TAP_GUARD`,** that only `playwright.config.ts` sets `off`. Not taken: reading `navigator.webdriver` at run time, which would turn it off for anyone's automation, silently. **(house choice)**

## Known limits

- **What counts as a control is a selector list.** A clickable element that isn't a button, a link, a field or one of the listed roles isn't guarded. **(house choice)**
- **A sync change while the person scrolls counts as their own scroll.** **(house choice)**
- **A toast stays above an iPhone's keyboard unverified,** as [Sheet's sidecar](Sheet.meta.md#known-limits) says of the sheet. **(house choice)**
