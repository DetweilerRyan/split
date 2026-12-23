# `AnimatedList`

[`AnimatedList.tsx`](AnimatedList.tsx) shows a list whose rows come, go and move with an animation, and never move under the person's finger. It's how the app keeps [Layout and motion's rules for what may move](../../../docs/user-experience/layout-and-motion.md#what-may-move) in a list others change.

## How to use it

Give it the items, each with an `id` it always keeps, and how to draw one:

```tsx
<AnimatedList
  as="ul"
  className="flex flex-col gap-2"
  items={books}
  renderItem={(book) => <BookRow title={book.title} />}
  heading={<h2>On this shelf</h2>}
  whenEmpty={<p>Nothing on this shelf yet.</p>}
/>
```

- **Pass the newest items on every render.** The list works out what changed, and when to show it.
- **Pass the heading as `heading`, and what an empty list says as `whenEmpty`.** They follow the rows that show, not the items passed.
  - Wrong: `{books.length > 0 && <h2>On this shelf</h2>}` above the list. The heading would go at once and move a row that still waits to.
- **Lay the rows out from the list's `className`,** such as with `gap`. The list draws the row's own element, and `renderItem` draws what's in it.
- **Expect a tap on an item that has just gone.** Its row stays, and works, while its going waits.

## What it needs from the root

A composition root says whether the page is at rest, with [`pageRest.ts`](pageRest.ts):

```tsx
const pageRest = createPageRest(document, scheduler);

<PageRestContext value={pageRest}>
  <Library />
</PageRestContext>;
```

The list throws without one. Every story has one, from [`.storybook/preview.ts`](../../../.storybook/preview.ts).

**In a test,** `fakePageRest()` from [`pageRest.testing.tsx`](pageRest.testing.tsx) gives a page at rest until `touched()`, and again once `letGo()`, with a `wrapper` to render in. [`pageRest.page.testing.ts`](pageRest.page.testing.ts) and [`pageRest.motion.testing.ts`](pageRest.motion.testing.ts) put real fingers and scrolls on a real page. [`AnimatedList.testing.tsx`](AnimatedList.testing.tsx) reads which fades and moves played.

## What it hides

- **What plays.** An added row fades in, a removed one fades out, and the rows that move slide, all together. The list first shows playing nothing. Under reduced motion only the fades play. The styles are the `list-row-*` rules in `app/index.css`.
- **When a change to what's listed shows:** as soon as the page is at rest. Changes that came meanwhile show together, and one undone meanwhile never shows. The page isn't at rest while:
  - a finger, a pen or a mouse's main button is down, or the tap it made may still be landing;
  - the page scrolls;
  - a layer marked `data-tap-layer="cover"`, such as a sheet, covers it, until that layer has gone.
- **What changes at once:** what a row says, even while a change to what's listed waits.
- **The place someone is reading,** which the browser's scroll anchoring keeps as a row comes or goes above the screen.

## Changing it

The reasons for its design are in [AnimatedList.meta.md](AnimatedList.meta.md). Read it only when changing or questioning the list or `pageRest`.
