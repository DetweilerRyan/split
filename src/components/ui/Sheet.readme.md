# `Sheet`

[`Sheet.tsx`](Sheet.tsx) is a modal bottom sheet: it rises from the bottom edge and slides back down, and a swipe down, a tap outside, Escape or its visible close dismisses it.

## The problem it solves

A phone's modal view should enter from the edge it belongs to and follow the finger when it's dragged away. Writing that from pointer events means tracking the finger, guessing a flick's speed, and animating the rest. It also means keeping Escape, a tap outside, focus and the browser's back gesture in step with the drag. Each sheet that did its own would close a different way.

`Sheet` builds the drag on the page's own scrolling, so the browser tracks the finger, carries a flick on and snaps the sheet open or away. It gives every way of closing one path. That path asks before discarding what the person typed, moves focus in and back, and honours reduced motion.

## How to use it

```tsx
import { useState, type ReactNode } from 'react';

import { Sheet } from '@/components/ui/Sheet';

type NicknameSheetProps = {
  readonly open: boolean;
  readonly onRename: (nickname: string) => void;
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** The browser's `confirm`, which the composition root passes. */
  readonly confirm: (question: string) => boolean;
  /** The page's status, shown in front of the sheet while it's up. */
  readonly status: ReactNode;
};

function NicknameSheet({ open, onRename, onClose, onGone, confirm, status }: NicknameSheetProps) {
  const [nickname, setNickname] = useState('');
  return (
    <Sheet
      title="Choose a nickname"
      open={open}
      applies="atOnce"
      onClose={onClose}
      onGone={onGone}
      inFront={status}
      discardWarning={
        nickname === '' ? undefined : { question: 'Discard the nickname you typed?', confirm }
      }
    >
      {({ close }) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onRename(nickname);
            close();
          }}
        >
          <input
            aria-label="Nickname"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
          />
          <button type="submit">Save nickname</button>
        </form>
      )}
    </Sheet>
  );
}

/** The caller holds the sheet's state: up, on its way out, or gone. */
type SheetState = 'open' | 'leaving' | 'gone';

function NicknameSetting(props: Omit<NicknameSheetProps, 'open' | 'onClose' | 'onGone'>) {
  const [sheet, setSheet] = useState<SheetState>('gone');
  return (
    <>
      {/* Pressed from the keyboard while the sheet is leaving, it brings it back up from where it
          is. A tap then waits, under the app's tap guard, until the sheet has uncovered it. */}
      <button onClick={() => setSheet('open')}>Change nickname</button>
      {sheet !== 'gone' && (
        <NicknameSheet
          {...props}
          open={sheet === 'open'}
          onClose={() => setSheet('leaving')}
          onGone={() => setSheet('gone')}
        />
      )}
    </>
  );
}
```

- **`title`** is the sheet's heading, which also names it for a screen reader.
- **`applies`** picks the visible close:
  - `'nothing'` gives a ✕ close button, for a sheet with nothing to apply;
  - `'atOnce'` gives "Done", for one whose changes apply as they're made.
- **`open`** says whether the sheet is up. It rises when it mounts. Set it to `false` and the sheet slides away; set it back to `true` before it's gone and it rises again from where it is.
- **`onClose`** is called when the person closes the sheet, whichever way, once they agree to any `discardWarning`. Set `open` to `false` there.
- **`onGone`** is called once the sheet is out of sight after `open` became `false`. Stop rendering it there.
- **`children`** is the content: an element, or a function given `{ close }`. Call `close` to dismiss the sheet the way its own close does, such as after the person picks an answer.
- **`discardWarning`** is optional: a `question` and a `confirm` that asks it, such as the browser's `confirm`, passed from a composition root. Pass it only while the sheet holds something the person would lose.
- **`inFront`** is optional: what shows in front of the sheet in its layer while it's open, such as the page's status banner. The page behind the sheet is inert while the sheet is open, so its own status can't be seen or heard. Once the sheet is leaving, it stops showing `inFront`, and the page shows its own again.
- **`focusOnClose`** is optional: a ref to where focus goes when the sheet closes, in place of what opened it.

## What it guarantees

- **One way to dismiss:**
  - Each way out goes through one path: a swipe down that leaves the sheet out of sight, a tap on the scrim, Escape, the ✕ or "Done", the content's `close`, and a close request such as Android's back gesture.
  - With a `discardWarning`, that path asks its question once. If the person says no, the sheet stays open, and after a swipe it rises back open.
  - Once `open` is `false`, the sheet stops being modal at once. Focus returns, the page behind takes Tab, and the sheet leaves the accessibility tree while it slides away. Where the app's [tap guard](tapGuard.readme.md) runs, a tap reaches only what the sheet no longer covers, once it has been uncovered for 500 ms. `onGone` follows when it's out of sight.
  - A close request the browser won't let the page cancel, such as Android's back gesture with no tap since the page loaded, closes it at once without asking, and calls `onClose` and then `onGone`.
  - A slow drag that settles back open asks nothing.
- **Focus:**
  - Focus moves to the sheet's first control when it opens, and returns to what opened it, or to `focusOnClose`, when it closes.
  - The page behind is inert, so focus and taps can't reach it.
  - Arrow Up, Page Up, Home and Shift+Space don't scroll the sheet away, even held, or pressed again, as the content reaches its top. What has focus still gets each of them that it uses in both Chromium and WebKit: a text input moves its caret on Home, and Shift+Space presses a button. There are two exceptions, which [the sidecar](Sheet.meta.md) details by browser:
    - **A key can still close the sheet,** with the content at its top, in a few places:
      - Arrow Up on a radio with none before it, or on the first option of a `select multiple`;
      - Page Up in a text area or editable content, with the caret at its start;
      - Home in a month, week or `datetime-local` input;
      - any of the four on something inside editable content that isn't editable text itself.
    - **A key can do nothing with the content at its top** where only some browsers use it, mostly Firefox. That's Page Up in a text input, Page Up and Home in a date or time, and Arrow Up and Home in read-only text.
- **Motion:**
  - The sheet enters from the bottom edge and leaves the same way.
  - A swipe follows the finger and carries on with the browser's own momentum, even while the sheet rises or slides away.
  - Where the app's [tap guard](tapGuard.readme.md) runs, the sheet's controls and its scrim take a tap only once they've been still for 500 ms. Its panel is marked as a cover, so nothing it still covers takes a tap as it slides away.
  - Under reduced motion, opening and closing are instant, and the sheet fades in briefly. A swipe still follows the finger, since that's the browser's scrolling.
- **Layout:**
  - The sheet is never taller than the screen less 2.5rem, so there's always scrim to tap.
  - Content taller than that scrolls inside the sheet, below its heading.
  - Its content leaves room at the bottom, so what's last can scroll out from under a notice in front of it, such as a toast.
  - Where the page asks the browser to shrink it for the on-screen keyboard, the sheet ends above it.
- **Targets:** its close is 44 by 44 CSS pixels.

## Rules for callers

- **Render it only while it's open or leaving,** as [React](../../../docs/engineering/react.md#layout)'s dialog rule says: set `open` to `false` in `onClose`, and stop rendering it in `onGone`. Never mount it with `open={false}`. An opener pressed from the keyboard while it's leaving sets `open` back to `true`; under the app's [tap guard](tapGuard.readme.md), a tap on it waits until 500 ms after the sheet uncovers it, as [Layout and motion](../../../docs/user-experience/layout-and-motion.md#when-a-control-takes-a-tap) asks. What happens otherwise:
  - **`onClose` ignored,** with `open` left `true`: the sheet stays up and modal, and it doesn't call `onClose` again. After a swipe it stays out of sight, still modal, so the page can't be reached.
  - **`onGone` ignored:** the sheet stays mounted out of sight, closed and inert, so it doesn't block the page. Its content stays in the page, and setting `open` to `true` brings it back.
  - **Mounted with `open={false}`:** it opens and closes at once, moving focus in and back, and calls `onGone`.
  - **Unmounted while it's leaving,** such as to show another sheet: it vanishes at once and gets no `onGone`. Focus stays where the person left it.
- **Pass `applies` for what the sheet's changes do,** never "Cancel" in its place.
- **Close it from inside through `close`,** not by unmounting it, so it slides away. Unmounting closes it at once, with no motion and no discard question.
- **Ask before discarding typed text as [Feedback and states](../../../docs/user-experience/feedback-and-states.md#interrupting) says,** by passing a `discardWarning` while the sheet holds such text.
- **Put the page's own status above `z-50`,** such as at `z-[60]`, so it shows in front of a sheet sliding away, which is fixed at `z-50`. An open sheet is in the browser's top layer, above it whatever its z-index.
- **Pass the page's status, such as its status banner, through `inFront`.** Don't import an app's own component into `Sheet`, which stays generic, as [code layout](../../../docs/engineering/code-layout.md#where-a-module-goes) says for `src/components/ui/`.
- **Show one sheet at a time,** as [Feedback and states](../../../docs/user-experience/feedback-and-states.md#controls) says. If another opener is tapped while one sheet is leaving, unmount the leaving one at once, then show the other.
- **On a page whose sheets hold a field, ask the browser to shrink the page for the keyboard,** with the viewport's `interactiveWidget: 'resizes-content'`. Safari ignores it.
- **Before putting a new kind of field in a sheet, check `usersOf` in [`Sheet.tsx`](Sheet.tsx),** which lists what uses each key that scrolls up. With the content at its top, a field missing from it can't use the key. One listed wrongly lets the key close the sheet.
- **Give each control inside it a target of at least 44 by 44 CSS pixels.**

## The principles it serves

- **[_Continuity_](../../../docs/user-experience/design-principles.md#9-continuity-every-change-shows-where-it-came-from):** it opens from the edge it belongs to and closes back the same way, and a drag follows the finger.
- **[_Calm_](../../../docs/user-experience/design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout):** only the person's own input moves it, and it asks before losing what they typed, rather than losing it.
- **[_Accessibility_](../../../docs/user-experience/design-principles.md#8-accessibility-everything-works-by-any-sense-and-input):** a visible close for every gesture, named content, focus in and back, and reduced motion.
- **[_Any phone, across the table_](../../../docs/user-experience/design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite):** it fits 320px, its close is a full-size target, and it stays above the keyboard where the browser allows.
- **[Feedback and states](../../../docs/user-experience/feedback-and-states.md#controls):** "Done" or a close button by what the sheet applies, and one path for its question, whichever way it closes.
- **[Layout and motion](../../../docs/user-experience/layout-and-motion.md#gestures):** a drag built on the page's own scrolling, at the browser's timing.
- **[_Deep modules_](../../../docs/engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour):** a few props over the scrolling, closing, focus and discard behaviour.
- **[_Honest types_](../../../docs/engineering/code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen):** `applies` is a union, not a boolean.
- **[_Core and shell_](../../../docs/engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it):** it names no global. The confirm a `discardWarning` asks with comes from the caller's composition root.

## How it's tested

- **[`Sheet.browser.test.tsx`](Sheet.browser.test.tsx)** drives the sheet in Chromium and WebKit under reduced motion, where it rises and leaves at once; WebKit skips the tests that read the accessibility tree. It covers:
  - opening, focus in and back, and the inert page;
  - the ✕, "Done", Escape, a tap on the scrim and a close request;
  - the discard question on each way out but the swipe;
  - each kind of field still taking the keys it uses;
  - the keyboard shortening the screen, and the tap guard holding a tap after the rise, on a fake clock.
- **[`Sheet.escape.browser.test.tsx`](Sheet.escape.browser.test.tsx)** checks Escape on a fresh page, pressed twice, with and without a question.
- **[`Sheet.motion.browser.test.tsx`](Sheet.motion.browser.test.tsx)** checks what needs real motion, with real touches sent through Chromium's input; WebKit skips the tests that touch, drag or read the accessibility tree. It covers:
  - opening and closing at once under reduced motion;
  - the keys, in a field too, held or pressed again as the content reaches its top, and the wheel, which the browser scrolls smoothly even under reduced motion;
  - the swipe, from content a key has scrolled to its top too, even one never let go, a slow drag that settles back, content that scrolls, and the discard question on a swipe;
  - while it slides away: focus on the opener, the sheet out of the accessibility tree, Tab and a tap reaching the page, the page growing, and rising again when `open` returns to `true`, as its opener does, with no tap guard running; and a jump back out of sight mid-rise.
- **[`Sheet.testing.browser.test.tsx`](Sheet.testing.browser.test.tsx)** checks that `atScrollWhere`, the helper for acting at a point in a slide, and `sheetRises` give up on the test's fake clock.
- **[`Sheet.testing.motion.browser.test.tsx`](Sheet.testing.motion.browser.test.tsx)** checks `atScrollWhere` on a real clock.
- **[`Sheet.stories.tsx`](Sheet.stories.tsx)** shows it open, with "Done", and with long content, at 390px and 320px, and axe checks each story.

## Changing this document

Why the sheet works this way, its sources, the options not taken and its known limits are in [Sheet.meta.md](Sheet.meta.md). Read it only when changing or questioning the sheet.
