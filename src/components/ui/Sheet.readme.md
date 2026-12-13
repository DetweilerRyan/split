# `Sheet`

[`Sheet.tsx`](Sheet.tsx) is a modal bottom sheet: it rises from the bottom edge, and a swipe down, a tap outside, Escape or its visible close dismisses it. The room's three sheets use it: who you are, the restaurant's details, and Share.

## The problem it solves

A phone's modal view should enter from the edge it belongs to and follow the finger when it's dragged away. Writing that from pointer events means tracking the finger, guessing a flick's speed, and animating the rest. It also means keeping Escape, a tap outside, focus and the browser's back gesture in step with the drag. Each sheet that did its own would close a different way.

`Sheet` builds the drag on the page's own scrolling, so the browser tracks the finger, carries a flick on and snaps the sheet open or away. It gives every way of closing one path. That path asks before discarding what the person typed, moves focus in and back, and honours reduced motion.

## How to use it

```tsx
function NicknameSheet({ onRename, onClose }: NicknameSheetProps) {
  const [nickname, setNickname] = useState('');
  return (
    <Sheet
      title="Choose a nickname"
      applies="atOnce"
      onClose={onClose}
      inFront={<Toast />}
      discardWarning={
        nickname === ''
          ? undefined
          : { question: 'Discard the nickname you typed?', confirm: deps.confirm }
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

// The caller renders it only while it's open, and forgets it in `onClose`.
{
  open && <NicknameSheet onRename={rename} onClose={() => setOpen(false)} />;
}
```

- **`title`** is the sheet's heading, which also names it for a screen reader.
- **`applies`** picks the visible close:
  - `'nothing'` gives a ✕ close button, for a sheet with nothing to apply;
  - `'atOnce'` gives "Done", for one whose changes apply as they're made.
- **`onClose`** is called once the sheet has closed, whichever way. Stop rendering the sheet there.
- **`children`** is the content: an element, or a function given `{ close }`. Call `close` to dismiss the sheet the way its own close does, such as after the person picks an answer.
- **`discardWarning`** is optional: a `question` and a `confirm` that asks it, such as the browser's `confirm`, passed from a composition root. Pass it only while the sheet holds something the person would lose.
- **`inFront`** is optional: what shows in front of the sheet in its layer, such as the page's toast. The page behind the sheet is inert while the sheet is open, so its own status can't be seen or heard.
- **`focusOnClose`** is optional: a ref to where focus goes when the sheet closes, in place of what opened it.

## What it guarantees

- **One way to dismiss:**
  - Each way out goes through one path: a swipe down that leaves the sheet out of sight, a tap on the scrim, Escape, the ✕ or "Done", the content's `close`, and a close request such as Android's back gesture.
  - With a `discardWarning`, that path asks its question once. If the person says no, the sheet stays open, and after a swipe it rises back open.
  - Once the close is decided, the sheet stops being modal at once. The page behind takes taps and focus while the sheet slides away, and `onClose` follows when it's out of sight.
  - A close request the browser won't let the page cancel, such as Android's back gesture with no tap since the page loaded, closes it at once without asking.
  - A slow drag that settles back open asks nothing.
- **Focus:**
  - Focus moves to the sheet's first control when it opens, and returns to what opened it, or to `focusOnClose`, when it closes.
  - The page behind is inert, so focus and taps can't reach it.
  - Arrow Up, Page Up and Home never scroll the sheet away.
- **Motion:**
  - The sheet enters from the bottom edge and leaves the same way.
  - A swipe follows the finger and carries on with the browser's own momentum. Nothing blocks a tap while it moves, rising or sliding away.
  - Under reduced motion, opening and closing are instant, and the sheet fades in briefly. A swipe still follows the finger, since that's the browser's scrolling.
- **Layout:**
  - The sheet is never taller than the screen less 2.5rem, so there's always scrim to tap.
  - Content taller than that scrolls inside the sheet, below its heading.
  - Where the page asks the browser to shrink it for the on-screen keyboard, the sheet ends above it.
- **Targets:** its close is 44 by 44 CSS pixels.

## Rules for callers

- **Render it only while it's open,** and stop in `onClose`. Don't give it an `open` prop.
- **Pass `applies` for what the sheet's changes do,** never "Cancel" in its place.
- **Close it from inside through `close`,** not by unmounting it, so it slides away. Unmounting closes it at once, with no motion and no discard question.
- **Pass a `discardWarning` only for text that would take long to type again,** and only while the sheet holds some.
- **Pass the page's status, such as its toast, through `inFront`.** Don't import an app's own component into `Sheet`, which stays generic, as [code layout](../../../docs/engineering/code-layout.md#where-a-module-goes) says for `src/components/ui/`.
- **Show one sheet at a time.**
- **On a page whose sheets hold a field, ask the browser to shrink the page for the keyboard,** with the viewport's `interactiveWidget: 'resizes-content'`, as the room's layout does. Safari ignores it.
- **Give each control inside it a target of at least 44 by 44 CSS pixels.**

## The principles it serves

- **[_Continuity_](../../../docs/user-experience/design-principles.md#9-continuity-every-change-shows-where-it-came-from):** it opens from the edge it belongs to and closes back the same way, and a drag follows the finger.
- **[_Calm_](../../../docs/user-experience/design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout):** only the person's own input moves it, and it asks before losing what they typed, rather than losing it.
- **[_Accessibility_](../../../docs/user-experience/design-principles.md#8-accessibility-everything-works-by-any-sense-and-input):** a visible close for every gesture, named content, focus in and back, and reduced motion.
- **[_Any phone, across the table_](../../../docs/user-experience/design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite):** it fits 320px, its close is a full-size target, and it stays above the keyboard where the browser allows.
- **[Feedback and states](../../../docs/user-experience/feedback-and-states.md#controls):** "Done" or a close button by what the sheet applies, and one question before discarding typed text, whichever way it closes.
- **[Layout and motion](../../../docs/user-experience/layout-and-motion.md#gestures):** a drag built on the page's own scrolling, at the browser's timing.
- **[_Deep modules_](../../../docs/engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour):** a few props over the scrolling, closing, focus and discard behaviour.
- **[_Honest types_](../../../docs/engineering/code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen):** `applies` is a union, not a boolean.
- **[_Core and shell_](../../../docs/engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it):** it names no global. The confirm a `discardWarning` asks with comes from the caller's composition root.

## How it's tested

- **[`Sheet.browser.test.tsx`](Sheet.browser.test.tsx)** drives the sheet in Chromium, with real touches sent through the browser's input. It covers:
  - opening and rising, focus in and back, and the inert page;
  - the ✕, "Done", Escape, a tap on the scrim and a close request;
  - the swipe, a slow drag that settles back, and content that scrolls;
  - the discard question on each way out, the swipe included;
  - the keyboard shortening the screen, a tap mid-rise, a tap on the page while it slides away, and the page growing as it does.
- **[`Sheet.escape.browser.test.tsx`](Sheet.escape.browser.test.tsx)** checks Escape on a fresh page, pressed twice, with and without a question.
- **[`Sheet.reduced-motion.browser.test.tsx`](Sheet.reduced-motion.browser.test.tsx)** checks it opens and closes at once under reduced motion.
- **[`Sheet.stories.tsx`](Sheet.stories.tsx)** shows it open, with "Done", and with long content, at 390px and 320px, and axe checks each story.
- **The room's sheets have tests of their own,** and the end-to-end tests scan each for accessibility barriers once it has risen.

## Changing this document

Why the sheet works this way, its sources, the options not taken and its known limits are in [Sheet.meta.md](Sheet.meta.md). Read it only when changing or questioning the sheet.
