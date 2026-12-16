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

A component needs nothing from it, apart from one marker on a layer:

| Marker                    | Put it on                                                                       | What the guard does                                                                                                                                                              |
| :------------------------ | :------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-tap-layer="cover"`  | The part of a layer that hides the page under it, such as a sheet's panel       | Holds each control it covers, as the layer leaves too. A control waits until 500 ms after it's uncovered.                                                                        |
| `data-tap-layer="notice"` | A layer that appears without the person's action, such as a toast or a snackbar | Lets taps through it to what's under it until it has shown the same thing for 500 ms. A change to what it shows starts that again. Its own click handler then takes a tap on it. |

- **Style a press with Tailwind's `active:`.** The stylesheet redefines `active:` to skip a control the guard is ignoring a press on, so no press style needs to know.
- **Don't time a control's readiness yourself,** or hold a tap with a timer or a flag. Add a case to the guard instead.

### In a test

- **An ordinary browser test drives it on a fake scheduler.** Install it with `guardTaps(clock)` from [`tapGuard.testing.ts`](tapGuard.testing.ts). Await its `settled()` before moving the clock on, so the guard has seen every change first.
- **A motion test runs it on real time,** with `guardTaps(createScheduler(window))`.
- **The end-to-end tests' build turns it off,** through `NEXT_PUBLIC_TAP_GUARD=off`, which the root reads.

## What it hides

- **One `pointerdown` listener, in the capture phase on the window.** At touch-down it finds the control under the finger, or else the dialog whose backdrop was tapped. If that control isn't ready, it prevents the press's default and stops its `click`. `pointerdown` itself still reaches every listener, so a drag, a swipe or a scroll that starts there steers as usual.
- **A click from the keyboard, a screen reader or a script,** whose `detail` is 0, acts at once.
- **A held Enter or Space whose repeats reach a control focus moved to** while the key was down are ignored.
- **When each control settled.** It reads each control's box at every frame while anything may be moving, and at touch-down. Observers and events only wake those reads. A control is ready 500 ms after it last appeared, moved 10 px or more, finished fading in, or was uncovered. Until then, it isn't, and nor is anything behind a modal dialog.
- **The person's own scroll.** A scroll they steered, by wheel, touch or key, moves nothing for the guard. A tap waits until 250 ms pass with no scroll.
- **View transitions.** While one plays, no control takes a tap. A control that moved in it waits 500 ms from its end.
- **The timings:** 500 ms, 10 px and 250 ms, which are its rules, not settings.

## Changing this document

The reasons for the guard's design, its sources and the options not taken are in [tapGuard.meta.md](tapGuard.meta.md). Read it only when changing or questioning the guard.
