# `Sheet`: reasons and sources

Why [`Sheet`](Sheet.tsx) works the way it does, the sources behind it, the options not taken, and its known limits. Read this only when changing or questioning the sheet. [`Sheet.readme.md`](Sheet.readme.md) says what it's for and how to use it.

The sheet was built on [#361](https://github.com/DetweilerRyan/split/issues/361), merged in [#367](https://github.com/DetweilerRyan/split/pull/367), and became the room's dialogs on [#348](https://github.com/DetweilerRyan/split/issues/348), in [#393](https://github.com/DetweilerRyan/split/pull/393). Each description below is as #393 left the sheet on 2026-12-13, unless it gives a later issue and date of its own.

## Where it lives

- **On 2026-12-11 the owner had it built beside its first users,** recorded on #361: "build the sheet in `app/r/[room]/_room-view/`, not `src/components/`. Both of its first users are in that folder."
- **On 2026-12-13 the owner moved it,** on #393 ([comment](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677092536)): "sheet should be moved into src/components and given a readme". The shared-folder check failed a module with one user there. The owner chose "Exempt design-system parts", so `src/components/ui/` holds generic UI primitives, as [code layout's sidecar](../../../docs/engineering/code-layout.meta.md#generic-ui-primitives-in-srccomponentsui) records.
- **To be generic, it stopped rendering the room's toast itself.** #367 rendered `Toast`, which reads the room's toast context, inside the sheet. #393 gave the sheet an `inFront` slot, which each room sheet fills with `<Toast />`. Not taken: a status prop holding only a message, which would have moved the toast's hold-on-hover into the sheet.

## Built on the page's own scrolling

- **[Layout and motion](../../../docs/user-experience/layout-and-motion.md#gestures) prefers a drag built on scrolling,** so the browser tracks the finger, carries a flick on with its own momentum, and snaps. The `<dialog>` covers the screen and scrolls, snapping either to an empty space as tall as the screen, where the sheet is out of sight, or to its end, where it's open.
- **Not taken on #361: pointer tracking with a spring on release.** It would need its own velocity estimate and its own spring, and it would fight the content's scrolling. No dependency was needed either way.
- **It closes on a `scroll` that reaches out of sight with no finger down, or a finger lifting there,** not on `scrollend`, which Safari has only since 26.2. A sheet waiting on `scrollend` would stay modal and invisible on an older iPhone (#367's review).
- **Opening and closing scroll smoothly, at the browser's timing,** not with a spring token, as [layout and motion](../../../docs/user-experience/layout-and-motion.md#animation) says for a scroll-snapped sheet. Under reduced motion they're instant, and the sheet fades in with the fast effects spring.
- **The scrim darkens as the sheet rises,** through a scroll-driven animation. A browser without them, such as Firefox on 2026-12-11, shows a still scrim.

## One way to dismiss

- **The owner asked for it on #348,** chosen on 2026-12-10: "a swipe goes through the same discard question as tapping outside and Escape (`discardWarning`), so a half-typed price isn't lost." [Feedback and states](../../../docs/user-experience/feedback-and-states.md#controls) says the sheet returns to open if the person keeps their text.
- **#393 gave every way out one function, `useClosing`'s `leave`,** the swipe included, after the second review of #393 found the swipe closing the dialog on its own path. `leave` asks first, then calls `onClose`, and the caller's `open: false` slides the sheet out of sight. A swipe has already moved the sheet out of sight when it's asked, so a "no" scrolls it back open, and a "yes" leaves it there, gone at once.
- **A decided close ends the modal state at once,** found by #393's review on 2026-12-13. The first version kept the dialog modal until the slide ended, so the page stayed inert, and a quick "pick Sam, then tap an item" lost the second tap. That broke _Calm_'s invariant "Never block a tap while something animates". Now `slideAway` marks the dialog `inert` and closes it, which returns focus and frees the page. The stylesheet keeps an inert sheet showing, fixed in front of the page, while it scrolls away, and `onGone` follows once it's out of sight. Not taken: keeping the dialog open and dropping only the scrim's pointer capture, since a modal dialog keeps the rest of the page inert whatever its own styles say.
- **Nothing remembers a "yes".** Once the person agrees, the sheet is already on its way out and can't be grabbed, so there's nothing to ask again. The first version kept the answer in a ref that never reset, which #393's review found.
- **A snap back out of sight mid-rise doesn't close it,** found on 2026-12-13 while checking #393's review fixes. The sheet counted as risen from its first frame up, so when something sent it back to the spacer during the smooth scroll, it read that as a swipe and closed itself. A browser test failed about one run in seven that way. Chrome re-snaps when the content's layout changes mid-scroll, which a phone can do as fonts load. Now the sheet is on its way up until it's fully open or a finger takes it, and while it is, reaching the top makes it carry on rising.
- **Nothing can stop the slide away.** A sheet on its way out doesn't snap, so a page that grows mid-scroll, as when a phone's keyboard goes after a tap on Join, can't re-snap it open. A `scrollend` finishes the close too, where the browser has it. Neither case was tried on a phone on 2026-12-13; a browser test grows the page mid-slide.
- **Not taken: asking only once the sheet is out of sight, for every way.** For the ✕ or Escape, the sheet would slide away, ask, and slide back.
- **Not taken on #367: one path for the button-like ways and another for the swipe.** #367 noted that a `discardWarning` would then need two places. #393 merged them before adding it.
- **No room sheet passes a `discardWarning` on 2026-12-13.** None holds text that takes long to type again: the identity sheet's name is a few letters. The owner decided on #393 that it asks nothing: "No, don't ask" ([recorded](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7683169294)).

## The caller holds `open`

- **The second review of #393 found three things the page couldn't do while a sheet slid away,** on 2026-12-13: the room's toast stayed hidden, since the room showed it only once the sheet was gone; a tap on the same opener did nothing; and a tap on another opener could put two sheets on screen. The coordinating session chose to fix them in #393.
- **The owner chose this on 2026-12-14,** after research on animating React components out before they unmount: **"A: open + onGone, update rule"** ([recorded](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7683295000)). [React](../../../docs/engineering/react.md#layout)'s dialog rule changed with it, and its sidecar records the research and the options not taken.
- **So the caller holds whether the sheet is up,** through `open`, and hears both moments: `onClose` when the person closes it, and `onGone` once it's out of sight. Before, the sheet was open while rendered, and its one `onClose` came only once it was gone, so the caller couldn't tell a leaving sheet from an open one.
  - **The page's status:** the room shows its own toast while no sheet is up, and a leaving sheet stops showing its `inFront`, so a status raised mid-slide is in a live region that isn't inert.
  - **The same opener:** `open` turning `true` before the sheet is gone brings it back up from where it is, as [layout and motion](../../../docs/user-experience/layout-and-motion.md#animation) asks: "Let a new tap redirect the motion from where it is". It doesn't snap until it's fully open, since a mandatory snap would jump it there.
  - **Another opener:** the room keeps one sheet, a union of which one and whether it's up, so showing another replaces a leaving one at once, which unmounts it mid-slide. Not taken: waiting for the leaving one to go before showing the other, which would need a queue and delay the person's tap.
- **Focus moves once.** A sheet unmounted mid-slide sent focus back when its dialog closed, so unmounting it doesn't send it again; it would pull focus from what the person did since. The third review of #393 asked for a test that fails without that guard. A drop from a focused button can't show it, since React gives focus back to that button after the commit; a drop with nothing focused, after a tap on something that isn't a control, does.
- **A leaving sheet's looks hang on `data-leaving`, not on `inert`,** from the third review of #393 on 2026-12-13. The room's toast was covered by the leaving sheet, fixed at `z-50`, and now sits at `z-[60]`. A browser's hit test passes through an inert element, so a test of what's on top lifts `inert` for one synchronous read, which a style keyed on `inert` would have dropped with it.

## "Done" or a close button

- **`applies: 'nothing' | 'atOnce'`** picks the close, as feedback and states asks: a ✕ when there's nothing to apply, and "Done" when changes apply as they're made. #393 made it a union, not a boolean, as [_honest types_](../../../docs/engineering/code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen) asks. "Save" and "Cancel", the third case, waits for a sheet that applies only on Save.
- **Content closes the sheet through `close`, from a render function,** added on #393 so the identity sheet slides away after a pick. #367 had left it out, since no caller needed it then. The function is rendered through a small `Content` component, so the React Compiler doesn't see `close`, which reads a ref, called during render.

## `ModalDialog`'s removal

- **#393 deleted `ModalDialog`,** the centred card the room's dialogs used before. Every dialog became a sheet, so it had no caller left, and keeping it would leave two ways to show one modal layer.
- **Its `discardWarning` moved here, and its tests became the sheet's,** including the second Escape on a fresh page.
- **`dialog-closedby-polyfill` went with it,** since the sheet closes itself rather than through `closedby`. The owner chose to remove it in #393 on 2026-12-13 ([decision](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677287340)). A later modal needs it back only if it uses native `closedby` while Safari lacks it; one built like this sheet, which handles the scrim tap in its own close path, doesn't.

## Focus

- **Focus moves to the first control when it opens,** its ✕ or "Done", as `showModal` does. Not taken on #367: focusing the dialog itself, since Chrome ignores `autofocus` on a `<dialog>`.
- **Rising back works out the sheet's styles before it opens again,** since [#414](https://github.com/DetweilerRyan/split/issues/414) on 2026-12-15.
  - **Found:** in Playwright's Linux WebKit, a sheet brought back mid-slide left focus on the page's `<body>`. Chromium focused its first control.
  - **Why:** a leaving sheet stays shown, so WebKit keeps the styles it worked out while the sheet was inert. `showModal` picks what to focus by those, and finds nothing.
  - **A plain closed `<dialog>` focuses fine,** since it isn't shown, so WebKit works its styles out afresh.
  - **The fix:** `riseBack` reads the dialog's `clientHeight` after lifting `inert`, which works the styles out in every engine. `checkVisibility()` did too, but Safari has it only since 17.4.
  - **Not taken:** focusing the first control by hand after `showModal`, which would repeat the browser's own choice.
  - **Unchecked on an iPhone:** Playwright's Linux WebKit isn't iOS Safari (#394).
- **`focusOnClose` takes a ref, not a callback,** so it works whether the sheet closes itself or its caller unmounts it.
- **Focus returns as the sheet starts leaving,** not once it's gone, since the dialog closes then. Motion tests check, while it's still on screen, that focus is on the opener, that no dialog is in the accessibility tree, and that Tab reaches the page.
- **Focus goes on to `focusOnClose` as the sheet closes the dialog,** since [#438](https://github.com/DetweilerRyan/split/issues/438) on 2026-12-18.
  - **Found:** with the browser tests under reduced motion, a sheet closed from its ✕ left focus on its opener, not on `focusOnClose`, in Chromium and WebKit. The joining screen's ✕ left it off the name field.
  - **Why:** the sheet sent focus on from the dialog's `close` event, which comes a task after `close()`. Under reduced motion, or after a swipe, the sheet is already out of sight, so it's gone at once, and its caller takes it off the page first. React then hears no `close`.
  - **Not taken:** waiting for the `close` event before calling `onGone`. It would hold a sheet that's out of sight on the page for no reason the person can see.
- **Arrow Up, Page Up and Home do nothing when they'd scroll the dialog itself.** One press scrolled the sheet away and closed it, which #367's review found.

## Taps as it rises and leaves

- **On 2026-12-16 a tap on the part of a leaving sheet still on screen reached the page beneath it ([#440](https://github.com/DetweilerRyan/split/issues/440)).** A leaving sheet is inert, which a browser's hit test passes through. In "Who are you on this bill?", a second tap after a pick could claim an item the person couldn't see. **(evidence)**, from a motion test that fails without the tap guard.
- **The fix is the app's [tap guard](tapGuard.readme.md), not the sheet.** The sheet marks its panel `data-tap-layer="cover"`, and the guard holds what the panel covers. The spike on [#442](https://github.com/DetweilerRyan/split/issues/442#issuecomment-7780915704) showed one piece fixes both #440 and [#441](https://github.com/DetweilerRyan/split/issues/441)'s rule for what a closing sheet uncovers. Not taken: lifting `inert` from the panel alone, which keeps the dialog in the accessibility tree as it leaves.
- **"Pick Sam, then tap an item" now waits 500 ms for its second tap.** The owner's trial of 2026-12-16 makes everything a closing sheet uncovers wait, as [Layout and motion's sidecar](../../../docs/user-experience/layout-and-motion.meta.md#when-a-control-takes-a-tap) says. Where the guard doesn't run, as in this sheet's own tests, the page still takes the tap at once.
- **A tap on the opener no longer brings a leaving sheet back, from 2026-12-16 ([#441](https://github.com/DetweilerRyan/split/issues/441)).** It follows from two of the owner's decisions there: a redirect is now for a drag, a swipe, a scroll or Escape, and, by the trial of (c), what a closing sheet uncovers waits 500 ms. The opener pressed from the keyboard, or `open` set back to `true` by code, still brings it back from where it is; the tests that check it run with no tap guard. **(house choice)**
- **#435's test that a tap reaches a control inside the sheet while it still rises was flipped on 2026-12-16.** It now checks the guard ignores that tap until the control has been still for 500 ms, by [#441](https://github.com/DetweilerRyan/split/issues/441)'s rules. **(house choice)**

## Known limits

- **The keyboard on an iPhone is unverified.** On 2026-12-13, the room's layout asked for `interactive-widget=resizes-content`, which Chrome and Firefox on Android honour, so a screen-tall sheet ends above the keyboard. #393's review scoped it to the room, since Next merges a segment's viewport into the root's key by key. iOS Safari ignores it, so whether the identity sheet's name field stays above the keyboard on an iPhone is untested. The owner has no iPhone ("i don't have an iphone", in a Claude Code session on 2026-12-13), so nobody could check. No `visualViewport` workaround was added: with no device to prove it on, it would be complexity no check had earned. [#394](https://github.com/DetweilerRyan/split/issues/394) is to verify it on a real iPhone or a device cloud.
- **The viewport growing mid-slide is checked only in a desktop browser.** A browser test grows the viewport while the sheet slides away, as when a phone's keyboard goes after a tap on Join, and the sheet still goes. On 2026-12-13 nobody had tried it on a phone, where the keyboard and the browser's toolbars resize the page in their own steps.
- **A caller that unmounts the sheet closes it at once,** with no motion and no question. `close` is the way to close it with both.
- **Closing under reduced motion has no fade out:** the sheet is gone as soon as it's out of sight. A fade would need the close held until an animation ends.
- **A close request the browser won't let the page cancel closes it at once, without asking `discardWarning`'s question.** Chrome sends such a `cancel` for Android's back gesture when the page has had no user activation since its last cancellable one. #393's review found it on 2026-12-13. It's harmless while no sheet sets a `discardWarning`, and `ModalDialog` had the same limit.
- **The content region shares the dialog's name.** The scrolling content is a `<section>` named by the title, so a screen reader that reaches it by focus or by landmark names what it reached. A screen reader then hears the title twice, once for the dialog and once for the region. #393's review raised it as a nit, and it was kept: dropping the name leaves a focusable region that says nothing when reached.
- **Whether a module in `src/components/ui/` stays generic is checked by review, not a tool,** as code layout's sidecar records.
