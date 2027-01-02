# `tapGuard`

[`tapGuard.ts`](tapGuard.ts) makes a tap act only on a control the person could have seen where it is. It's how the app keeps [Layout and motion's rules for when a control takes a tap](../../../docs/user-experience/layout-and-motion.md#when-a-control-takes-a-tap).

## The problem it solves

A finger is often on its way before what's under it changes: a sheet rises, a row slides, another phone's change pushes a list. A tap then lands on a control the person never saw there.

Each component that moves could hold its own controls back. Every one would then need the same timings, and a new cause of motion would need new code. The guard instead watches where every control is, whatever moved it. It decides at touch-down whether that control takes the tap.

## How to use it

Install it once, at a composition root, with the page's window and the app's scheduler, and stop it when the root goes:

```tsx
useEffect(() => installTapGuard(window, scheduler).stop, [scheduler]);
```

A component needs nothing from it. One that shows a layer over the page [marks it](page-layer/README.md), and the guard reads the marker:

| A layer marked | What the guard does                                                                                                                                                                                  |
| :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cover`        | Holds each control it covers, as the layer leaves too. A control waits until it has been uncovered for as long as [the rules](#what-it-hides) say.                                                   |
| `notice`       | Lets taps through it to what's under it until it has shown the same thing for as long as a control waits. A change to what it shows starts that again. Its own click handler then takes a tap on it. |

The guard writes one attribute of its own:

| Attribute       | The guard sets it on                                                      | Read by                                                                                          |
| :-------------- | :------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------- |
| `data-tap-held` | A control whose press it's ignoring, from touch-down until the press ends | The stylesheet's `active:` variant, in `app/index.css`, so an ignored press shows no press style |

Code the guard can rely on follows [React's rules for taps](../../../docs/engineering/react.md#taps): where to style a press, which events to act on, what to make tappable, and never to time a tap itself.

### In a test

- **An ordinary browser test drives it on a fake scheduler.** Install it with `guardTaps(clock)` from [`tapGuard.testing.ts`](tapGuard.testing.ts). Await its `settled()` before moving the clock on, so the guard has seen every change first.
- **A motion test runs it on real time,** with `guardTaps(createScheduler(window))`.
- **A composition root's test runs the one its root installs,** as [Component and hook testing](../../../docs/engineering/testing/component-and-hook-testing.md#how-the-conventions-apply) says.
- **Every story runs with it,** as the room does: [`.storybook/preview.ts`](../../../.storybook/preview.ts) installs it once the story has first rendered, and stops it when the story goes. The `userEvent` it gives a story awaits `whenTakesTaps(element)` before each tap, as [Stories](../../../docs/engineering/stories.md#writing-one) says. `whenTakesTaps` resolves once the running guard would take a tap on the element, or at once if no guard runs.
- **The end-to-end tests' build turns it off,** through `NEXT_PUBLIC_TAP_GUARD=off`, which the root reads.

### Checking its hold

- **Check its exact length in an ordinary browser test:** a tap ignored at 499 ms and taken at 500. Tap with `userEvent`, which waits for the control to stop moving, then lands while the fake clock says it's too soon.
- **Leave the clock alone in a motion test.**
  - Wrong: `guardTaps(fakeScheduler())` in a motion test, moving the clock on past the 500 ms by hand.
- **On real time, send a tap the guard should ignore at once, and first check it comes within the hold.** Press and click what the browser hit-tests at the control's middle. Time the hold from the kind of moment [a "no sooner than" check](../../../docs/engineering/testing/motion-testing.md#writing-one) uses. A busy machine then fails at that check, naming why, rather than letting the tap through by chance. `userEvent`'s round trip can outlast the 500 ms on a busy machine.
  - Wrong: `await userEvent.click(confirm)` 300 ms after a sheet rose, then expecting the guard to have ignored it.
- **On real time, check how long it holds by tapping until it takes a tap.** Start just before the hold ends, and tap every few milliseconds. Expect the first tap taken no sooner than 500 ms after the guard's own first reading of the clock. Expect it no later than a ceiling that leaves room for a busy machine's lag.
  - **Before those taps, send one about 300 ms into the hold that the guard should ignore.** A busy machine can start the last taps too late to see a hold that's far too short.
  - Wrong: timing the hold with `whenTakesTaps`, which also waits for two still frames, so a hold that much short passes.

## What it hides

- **One `pointerdown` listener, in the capture phase on the window.** At touch-down it finds the control under the finger, or else the dialog whose backdrop was tapped. If that control isn't ready, it prevents the press's default and stops its `click`. `pointerdown` itself still reaches every listener, so a drag, a swipe or a scroll that starts there steers as usual.
- **A click from the keyboard, a screen reader or a script,** whose `detail` is 0, acts at once.
- **A held Enter or Space whose repeats reach a control focus moved to** while the key was down are ignored.
- **When each control settled.** It reads each control's box at every frame while anything may be moving, and at touch-down. Observers and events only wake those reads; its own writes don't. A control is ready once it has stayed still for as long as [Layout and motion](../../../docs/user-experience/layout-and-motion.md#when-a-control-takes-a-tap) asks, after it last appeared, moved, finished fading in, or was uncovered. Until then, it isn't, and nor is anything behind a modal dialog. An animation that never ends, such as a pulse, doesn't count.
- **The person's own scroll.** A scroll of what they steered, by wheel, by a finger or a pen the browser takes over to pan, or by a key that isn't Space on a control or any key in a field, moves nothing in it for the guard, apart from what's in a dialog, which scrolls apart from the page. So does the scroll's momentum. A finger's or a pen's move alone steers nothing. Any other scroll, such as a sheet rising, moves what it scrolls. While their scroll goes on, a tap does nothing.
- **View transitions.** While one plays, no control takes a tap. A control that moved in it waits from its end.
- **The timings,** `HOLD_MS` and `MOVE_PX` in [`tapGuard.ts`](tapGuard.ts), and `SCROLL_STOPS_MS`, the person's own scroll's window, in [`_tap-guard/ownScroll.ts`](_tap-guard/ownScroll.ts). They're its rules, not settings.

## Known limits

- **A control the guard can't see as one isn't held:** a clickable `<div>` with no control's role, or a handler on press or lift events. [React's rules for taps](../../../docs/engineering/react.md#taps) keep code from relying on either.
- **A press style the stylesheet's `active:` doesn't reach,** such as `group-active:`, still shows on a held control.

## Changing this document

The reasons for the guard's design, its sources and the options not taken are in [tapGuard.meta.md](tapGuard.meta.md). Read it only when changing or questioning the guard.
