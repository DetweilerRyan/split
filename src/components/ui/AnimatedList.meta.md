# `AnimatedList`: reasons and sources

Why [`AnimatedList`](AnimatedList.readme.md) and `pageRest` are built as they are.

## When a change shows

- **One rule for every reason to wait, as plain logic in `_animated-list/whenToShow.ts`.** Each way of getting stuck, and each mix of reasons, is then a test with no browser.
- **It decides again until the change is drawn, not once.** React holds a change back while another transition plays, and a finger can land in that time. The change then goes back to waiting.
- **Only a change to who's listed waits, so an item's own change shows at once.** A total that lags is wrong; a row that lags is only late.
- **The list works out who was listed from the items themselves.** That comparison is in one function, so a change that says what the person did could replace it.
- **A removed row's place closes at once, in one move with its fade.** The tap guard stops a tap on a row that has just moved.
  - **Option not taken: leaving a gap until the person scrolls or taps elsewhere.** It needed measuring, the person's own scroll told from the page's, and who removed whom.
- **No say over what counts as loading.** The room's first answer to a saved copy plays like any other change.
  - **Option not taken: a `loading` prop that shows such a change at once.** It was one more rule for every screen to pass on.
  - **Option not taken: Suspense.** It would hide the names a saved copy already shows.
  - **Cost:** several rows can move at once just after a room opens.

## How it plays

- **`useDeferredValue` carries a change that's due.** React animates a `<ViewTransition>` only in a transition, and an update from a store read through `useSyncExternalStore` can't be one.
- **`heading` and `whenEmpty` are props, though a screen could draw them itself.** While the last row waits to go, a heading drawn from the newest items goes at once, and the row moves up under the finger.
  - **Option not taken: a function that draws what's around the list.** It told every screen that the rows lag.
- **Each row is a square box around what it draws.** React counts a rounded element beside one that moved as changed, so a row that didn't move would animate.

## When the page is at rest

- **It comes from the root through a context.** It's a fact about the page, and every screen between would otherwise pass on a scheduler it doesn't use.
- **It's told in a task of its own, and the list keeps it in state.** React renders what a touch changes at once, and drops the animation of a view transition the browser hasn't started yet.
  - **Option not taken: `useSyncExternalStore`.** It always renders at once.
  - **Cost:** a change to a store in those same few milliseconds, such as a claim, still drops the animation. The rows then jump.
- **Fingers are counted from touch events, and pens and mice from pointer events.** The browser cancels a finger's pointer as it starts to scroll, with the finger still down. A pen may send no touch events at all ([#512](https://github.com/DetweilerRyan/split/issues/512)).
- **A press ends at its click, or 150 ms after the lift when none comes.** A change that showed between the two could move a row out from under the tap. A drag makes no click, and nor does a tap the tap guard stops.
- **The same 150 ms ends a scroll where the browser has no `scrollend`,** as Safari hasn't before 26.2. A longer wait only delays the change.
- **It lays nothing out as the page scrolls.** In WebKit, that turns the page's scroll anchoring off for good ([#416](https://github.com/DetweilerRyan/split/issues/416)).
- **It finds a layer over the page by the tap guard's `cover` marker,** which already means that, and which a sheet keeps until it has gone.
  - **Option not taken: each sheet telling the page it's up.** Every layer would need the context, and one that forgot would let rows move under it.

## Known limits

- **In WebKit, a row removed above the screen moves the page when the person is within a row of its end.** The browser shortens the scroll before it anchors. Checked in Playwright's WebKit on 2026-12-23.
