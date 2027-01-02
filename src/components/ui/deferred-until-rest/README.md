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
- **If your rows take focus, decide where it goes when the focused row is removed.** The hook moves no focus, so it would fall to the page's body. [Accessibility](../../../../docs/user-experience/accessibility.md#focus) says how to choose.
  - **Move it as the row leaves the page,** not as its item leaves what you pass the hook. The row may still be waiting to go.
- **Don't use it in a sheet whose list can change while it's up.** The sheet covers the page, so its own list waits too, until the sheet has gone.
- **Don't use it for a list of hundreds.** The page freezes as so many rows play.

## What it needs from the root

The hook asks [`pageRest`](../page-rest/README.md) whether the page is at rest, and throws when no composition root provides one. [Its readme](../page-rest/README.md#how-to-use-it) says how a root does.

## In a test

- **Render in the `wrapper` of a [fake page](../page-rest/README.md#in-a-test).**
- **Read which fades and moves played** with [`useDeferredUntilRest.testing.tsx`](useDeferredUntilRest.testing.tsx).
- **In a screen's motion test, check only what the screen writes itself:** its `<ViewTransition>`s, and the square element in each.
  - **One test of someone joining as another leaves covers a screen's rows.** It fails when a row's `enter`, `exit` or `update` is missing.
  - **Add one that a change to what a row says plays nothing,** when the screen works that out itself, as it does a total.
  - **Add one for what else the screen draws,** such as its empty words, or something pinned over the rows.
  - Wrong: a screen's test that a change waits for a scroll to end. The hook's own tests cover when a change shows.

## What it promises

- **A change to who's listed, or to their order, shows as soon as the page is at rest,** in a transition. Changes that came meanwhile show together, and one undone meanwhile never shows. [`pageRest`](../page-rest/README.md#what-counts-as-at-rest) says what keeps the page from rest.
- **What an item says shows at once,** even while a change to who's listed waits, and starts no transition. An item that has gone keeps what it last said until its row has.
- **The first items show at once,** whatever the person is doing, and play nothing.

What plays is in the `list-row-*` rules in `app/index.css`: an added row fades in, a removed one fades out, and the rows that move slide. Under reduced motion only the fades play. The browser's scroll anchoring keeps the place someone is reading as a row comes or goes above the screen.

## Changing this document

The reasons for its design are in [README.meta.md](README.meta.md). Read it only when changing or questioning the hook.
