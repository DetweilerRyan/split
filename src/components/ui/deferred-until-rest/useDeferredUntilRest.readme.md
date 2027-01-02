# `useDeferredUntilRest`

[`useDeferredUntilRest.ts`](useDeferredUntilRest.ts) says which items of a list to show now. It holds back others' changes while the person touches or scrolls the page. A `<ViewTransition>` around each row then plays them. It's how the app keeps [Layout and motion's rules for what may move](../../../../docs/user-experience/layout-and-motion.md#what-may-move).

## How to use it

Give it the newest items, each with an `id` it always keeps, and draw what it returns:

```tsx
function Shelf({ books: newest }: ShelfProps) {
  const books = useDeferredUntilRest(newest);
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
  - Wrong: `{newest.length > 0 && <h2>On this shelf</h2>}`. The heading would go at once, and move a row that still waits to.
- **Put a square element right inside each `<ViewTransition>`,** as the `<li>` is here.
  - **Round what's inside it instead.** Rows that didn't move would animate too if that element were rounded.
- **Give the empty and the filled version each its own keyed `<ViewTransition>`.** One then fades out as the other fades in, and the rows inside play no fade of their own.
- **Pass items that stay the same objects until what they say changes.**
  - Wrong: `useDeferredUntilRest(books.map((book) => ({ ...book })))`. The items are new on every render, so React stops with "Too many re-renders".
  - **If a component makes its items, call the hook in a child it passes them to.**
  - **Don't trust a passing test to catch this.** The React Compiler can hide the mistake, by keeping the items from one render to the next. Where it can't, the list crashes at a later render.
- **Expect a tap on an item that has just gone.** Its row stays, and works, while its going waits.
- **If your rows take focus, decide where it goes when the focused row is removed.** The hook moves no focus, so it would fall to the page's body.
- **Don't use it in a sheet whose list can change while it's up.** The sheet covers the page, so its own list waits too, until the sheet has gone.
- **Don't use it for a list of hundreds.** The page freezes as so many rows play.

## What it needs from the root

A composition root says whether the page is at rest, with [`pageRest.ts`](../page-rest/pageRest.ts):

```tsx
const pageRest = createPageRest(document, scheduler);

<PageRestContext value={pageRest}>
  <Library />
</PageRestContext>;
```

The hook throws without one. Every story has one, from [`.storybook/preview.ts`](../../../../.storybook/preview.ts).

**In a test,** `fakePageRest()` from [`pageRest.testing.tsx`](../page-rest/pageRest.testing.tsx) gives a page at rest until `touched()`, and again once `letGo()`, with a `wrapper` to render in. [`pageRest.page.testing.ts`](../page-rest/pageRest.page.testing.ts) and [`pageRest.motion.testing.ts`](../page-rest/pageRest.motion.testing.ts) put real fingers and scrolls on a real page. [`useDeferredUntilRest.testing.tsx`](useDeferredUntilRest.testing.tsx) reads which fades and moves played.

## What it promises

- **A change to who's listed, or to their order, shows as soon as the page is at rest,** in a transition. Changes that came meanwhile show together, and one undone meanwhile never shows. The page isn't at rest while:
  - a finger, a pen or a mouse's main button is down;
  - the tap one of them made may still be landing;
  - the page scrolls, until the browser says it has ended or the page hasn't moved for a while;
  - a layer marked `data-tap-layer="cover"`, such as a sheet, covers it, until that layer has gone.
- **What an item says shows at once,** even while a change to who's listed waits, and starts no transition. An item that has gone keeps what it last said until its row has.
- **The first items show at once,** whatever the person is doing, and play nothing.

What plays is in the `list-row-*` rules in `app/index.css`: an added row fades in, a removed one fades out, and the rows that move slide. Under reduced motion only the fades play. The browser's scroll anchoring keeps the place someone is reading as a row comes or goes above the screen.

## Changing this document

The reasons for its design are in [useDeferredUntilRest.meta.md](useDeferredUntilRest.meta.md). Read it only when changing or questioning the hook or `pageRest`.
