# `useShownItems`

[`useShownItems.ts`](useShownItems.ts) says which items of a list to show now, holding back others' changes while the person touches or scrolls the page. A `<ViewTransition>` around each row plays the change. It's how the app keeps [Layout and motion's rules for what may move](../../../docs/user-experience/layout-and-motion.md#what-may-move).

## How to use it

Give it the newest items, each with an `id` it always keeps, and draw what it returns:

```tsx
function Shelf({ books: newest }: ShelfProps) {
  const books = useShownItems(newest);
  return (
    <section>
      {books.length === 0 ? (
        <ViewTransition key="empty" default="none" enter="list-row-enter" exit="list-row-exit">
          <p>Nothing on this shelf yet.</p>
        </ViewTransition>
      ) : (
        <ViewTransition key="books" default="none" enter="list-row-enter" exit="list-row-exit">
          <h2>On this shelf</h2>
          <ul className="flex flex-col gap-2">
            {books.map((book) => (
              <ViewTransition
                key={book.id}
                default="none"
                enter="list-row-enter"
                exit="list-row-exit"
                update="list-row-move"
              >
                <li>
                  <BookRow title={book.title} />
                </li>
              </ViewTransition>
            ))}
          </ul>
        </ViewTransition>
      )}
    </section>
  );
}
```

- **Draw everything about who's listed from what it returns:** the rows, the heading, a label, and what an empty list says.
  - Wrong: `{newest.length > 0 && <h2>On this shelf</h2>}`. The heading would go at once and move a row that still waits to.
- **Put a square element right inside each `<ViewTransition>`,** as the `<li>` is here, and round what's in it. React counts a rounded element beside one that moved as changed, so rows that didn't move would animate too.
- **Give the empty and the filled version each its own keyed `<ViewTransition>`,** so one fades out as the other fades in. The rows inside then don't play a fade of their own.
- **Pass items that stay the same objects until what they say changes,** as the room's store's do. If a component makes them, call the hook in a child it passes them to, as `ParticipantCards` does.
  - Wrong: `useShownItems(books.map((book) => ({ ...book })))`. The items are new on every render, so React stops with "Too many re-renders".
  - **This mistake can pass every test.** The React Compiler can hide it by keeping the items from one render to the next. Where it can't, the list still shows at first, and crashes when it next renders.
- **Expect a tap on an item that has just gone.** Its row stays, and works, while its going waits.
- **Decide where focus goes when the focused row is removed, if your rows take focus.** The hook moves no focus, so it falls to the page's body. What's right depends on the screen.
- **Don't use it in a sheet whose list can change while it's up.** The sheet covers the page, so its own list waits too, until the sheet has gone.
- **Don't use it for hundreds of rows.** React is slow with that many `<ViewTransition>`s ([react#38444](https://github.com/facebook/react/issues/38444)).

## What it needs from the root

A composition root says whether the page is at rest, with [`pageRest.ts`](pageRest.ts):

```tsx
const pageRest = createPageRest(document, scheduler);

<PageRestContext value={pageRest}>
  <Library />
</PageRestContext>;
```

The hook throws without one. Every story has one, from [`.storybook/preview.ts`](../../../.storybook/preview.ts).

**In a test,** `fakePageRest()` from [`pageRest.testing.tsx`](pageRest.testing.tsx) gives a page at rest until `touched()`, and again once `letGo()`, with a `wrapper` to render in. [`pageRest.page.testing.ts`](pageRest.page.testing.ts) and [`pageRest.motion.testing.ts`](pageRest.motion.testing.ts) put real fingers and scrolls on a real page. [`useShownItems.testing.tsx`](useShownItems.testing.tsx) reads which fades and moves played.

## What it promises

- **A change to who's listed, or to their order, shows as soon as the page is at rest,** in a transition. Changes that came meanwhile show together, and one undone meanwhile never shows. The page isn't at rest while:
  - a finger, a pen or a mouse's main button is down, or the tap it made may still be landing;
  - the page scrolls, until the browser says it has ended or the page hasn't moved for a while;
  - a layer marked `data-tap-layer="cover"`, such as a sheet, covers it, until that layer has gone.
- **What an item says shows at once,** even while a change to who's listed waits, and starts no transition. An item that has gone keeps what it last said until its row has.
- **The first items show at once,** whatever the person is doing, and play nothing.

What plays is in the `list-row-*` rules in `app/index.css`: an added row fades in, a removed one fades out, and the rows that move slide. Under reduced motion only the fades play. The browser's scroll anchoring keeps the place someone is reading as a row comes or goes above the screen.

## Changing it

The reasons for its design are in [useShownItems.meta.md](useShownItems.meta.md). Read it only when changing or questioning the hook or `pageRest`.
