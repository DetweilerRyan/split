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

A component needs nothing from it, apart from one marker on a layer. The guard reads the marker, and writes one attribute, `data-tap-held`, which the stylesheet reads:

| Marker                    | Put it on                                                                       | What the guard does                                                                                                                                                                                  |
| :------------------------ | :------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-tap-layer="cover"`  | The part of a layer that hides the page under it, such as a sheet's panel       | Holds each control it covers, as the layer leaves too. A control waits until it has been uncovered for as long as [the rules](#what-it-hides) say.                                                   |
| `data-tap-layer="notice"` | A layer that appears without the person's action, such as a toast or a snackbar | Lets taps through it to what's under it until it has shown the same thing for as long as a control waits. A change to what it shows starts that again. Its own click handler then takes a tap on it. |

| Attribute       | The guard sets it on                                                      | Read by                                                                                          |
| :-------------- | :------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------- |
| `data-tap-held` | A control whose press it's ignoring, from touch-down until the press ends | The stylesheet's `active:` variant, in `app/index.css`, so an ignored press shows no press style |

- **Style a press with Tailwind's `active:`, on the control itself.** The stylesheet redefines `active:` to skip a control carrying `data-tap-held`. It doesn't reach `group-active:`, `peer-active:`, `[&:active]:` or an ancestor's `active:`.
- **Act on `click`,** never on `pointerdown`, `pointerup`, `mousedown`, `touchstart` or `touchend`: the guard stops only the click.
- **Give anything tappable a control's element or role,** such as a `<button>` or `role="button"`: the guard holds only what it counts as a control.
- **Don't time a control's readiness yourself,** or hold a tap with a timer or a flag. Add a case to the guard instead.

[React](../../../docs/engineering/react.md#taps) states these as rules.

### In a test

- **An ordinary browser test drives it on a fake scheduler.** Install it with `guardTaps(clock)` from [`tapGuard.testing.ts`](tapGuard.testing.ts). Await its `settled()` before moving the clock on, so the guard has seen every change first.
- **A motion test runs it on real time,** with `guardTaps(createScheduler(window))`.
- **The end-to-end tests' build turns it off,** through `NEXT_PUBLIC_TAP_GUARD=off`, which the root reads.

## What it hides

- **One `pointerdown` listener, in the capture phase on the window.** At touch-down it finds the control under the finger, or else the dialog whose backdrop was tapped. If that control isn't ready, it prevents the press's default and stops its `click`. `pointerdown` itself still reaches every listener, so a drag, a swipe or a scroll that starts there steers as usual.
- **A click from the keyboard, a screen reader or a script,** whose `detail` is 0, acts at once.
- **A held Enter or Space whose repeats reach a control focus moved to** while the key was down are ignored.
- **When each control settled.** It reads each control's box at every frame while anything may be moving, and at touch-down. Observers and events only wake those reads; its own writes don't. A control is ready once it has stayed still for as long as [Layout and motion](../../../docs/user-experience/layout-and-motion.md#when-a-control-takes-a-tap) asks, after it last appeared, moved, finished fading in, or was uncovered. Until then, it isn't, and nor is anything behind a modal dialog. An animation that never ends, such as a pulse, doesn't count.
- **The person's own scroll.** A scroll of what they steered, by wheel, by a touch the browser takes over to pan, or by a key that isn't Space on a control or any key in a field, moves nothing in it for the guard. So does the scroll's momentum. A finger's move alone steers nothing. Any other scroll, such as a sheet rising, moves what it scrolls. While their scroll goes on, a tap does nothing.
- **View transitions.** While one plays, no control takes a tap. A control that moved in it waits from its end.
- **The timings,** `HOLD_MS`, `MOVE_PX` and `SCROLL_STOPS_MS` in [`tapGuard.ts`](tapGuard.ts), which are its rules, not settings.

## Known limits

- **A control the guard can't see as one isn't held:** a clickable `<div>` with no control's role, or a handler on press or lift events. [The rules above](#how-to-use-it) keep code from relying on either.
- **A press style the stylesheet's `active:` doesn't reach** still shows on a held control, as [How to use it](#how-to-use-it) lists.
- **Two own-scroll rules:** `usePeopleInPlace.ts`, from before the guard, has its own scroll keys and 250 ms for whether the person scrolled the people list. It asks something else, "has the person scrolled since", so it doesn't share the guard's. Making them one is a follow-up.

## Changing this document

The reasons for the guard's design, its sources and the options not taken are in [tapGuard.meta.md](tapGuard.meta.md). Read it only when changing or questioning the guard.
