# `useShownItems`: reasons and sources

Why [`useShownItems`](useShownItems.readme.md) and `pageRest` are built as they are.

## When a change shows

- **One rule for every reason to wait, as plain logic.** `_page-rest/restOfPage.ts` says whether the page is at rest, its waits included, and `_shown-items/shownItems.ts` what a list then shows. Each way of getting stuck, and each mix of reasons, is a test with no browser.
- **It decides again until the change is drawn, not once.** React holds a change back while another transition plays, and a finger can land in that time. The change then goes back to waiting.
- **Only a change to who's listed waits, so an item's own change shows at once.** A total that lags is wrong; a row that lags is only late.
- **The list works out who was listed from the items themselves.** That comparison is in one function, so a change that says what the person did could replace it.
- **A removed row's place closes at once, in one move with its fade.** The tap guard stops a tap on a row that has just moved.
  - **Option not taken: leaving a gap until the person scrolls or taps elsewhere.** It needed measuring, the person's own scroll told from the page's, and who removed whom.
- **No say over what counts as loading.** The room's first answer to a saved copy plays like any other change.
  - **Option not taken: a `loading` prop that shows such a change at once.** It was one more rule for every screen to pass on.
  - **Option not taken: Suspense.** It would hide the names a saved copy already shows.
  - **Cost:** several rows can move at once just after a room opens.

## Why it waits at all

`<ViewTransition>` and `useDeferredValue` do the rest, but nothing in React holds a change back while the page is in use.

- **A finger down:** a row that moves then sends the tap to its neighbour.
- **A scroll:**
  - On iOS, starting a view transition stops a scroll in progress ([WebKit bug 288795](https://bugs.webkit.org/show_bug.cgi?id=288795), still marked new when read on 2026-12-23).
  - A scroll during one leaves the rows lagging behind the page, in Playwright's Chromium and WebKit, on 2026-12-23.
- **A sheet up:** a view transition draws the rows over it.
  - **Option not taken: giving the sheet a transition name.** That kept the rows under it in Chromium but not in WebKit, on 2026-12-23.

## How it plays

- **It's a hook that draws nothing.** Each screen writes its own markup, and React's own `<ViewTransition>` plays it.
  - **Option not taken: a list component.** It needed props for the element, the heading, the empty words and the rows, so each screen's markup had to fit it.
  - **Cost:** each screen repeats the same `<ViewTransition>` props. Reopen when a third one does.
- **`useDeferredValue` carries a change that's due.** React animates a `<ViewTransition>` only in a transition, and an update from a store read through `useSyncExternalStore` can't be one.
- **What an item says goes around the deferred value.** Through it, a changed total alone would start a view transition, and the tap guard refuses taps while one plays.
  - **Cost:** the hook keeps each item's last words in state, so it needs items that stay the same objects.
- **Rows aren't wrapped in `memo`.** React counts a row as changed when it changes the page, not when it renders again. With React 19.3.1 on 2026-12-23, a row given a new handler on every render played nothing as another came.

## When the page is at rest

- **It comes from the root through a context.** It's a fact about the page, and every screen between would otherwise pass on a scheduler it doesn't use.
- **Fingers are counted from touch events, and pens and mice from pointer events.** The browser cancels a finger's pointer as it starts to scroll, with the finger still down. A pen may send no touch events at all ([#512](https://github.com/DetweilerRyan/split/issues/512)).
- **Only the last pen or mouse pressed is followed.** A pen gets a new id each time it comes near, so one whose lift was never heard would otherwise keep the page from rest for good.
  - **Cost:** with a mouse button and a pen down together, the page is at rest once the later one lifts.
- **A press ends at its click, or 150 ms after the lift when none comes.** A change that showed between the two could move a row out from under the tap. A drag makes no click, and nor does a tap the tap guard stops.
- **A scroll ends by itself once the page hasn't moved for a while, whatever the browser says.** A page that changes under a scroll can get its last `scroll` after its `scrollend`, or no `scrollend` at all. The room does this as it hides behind another page. Seen in Playwright's Chromium and WebKit on 2026-12-23.
  - **1000 ms where the browser has `scrollend`.** It says so itself nearly always, so this wait only has to be longer than any pause in a scroll. 150 ms ended a scroll the browser hadn't finished.
  - **150 ms where it hasn't,** as Safari hasn't before 26.2. Every scroll there waits this long, so it's short.
  - **Option not taken: `scrollend` alone.** A list then showed no change until the person next scrolled.
  - **Cost:** a pen that sends no touches, held still for over a second in the middle of a scroll, counts as at rest. A row can then move under it.
- **It lays nothing out as the page scrolls.** In WebKit, that turns the page's scroll anchoring off for good ([#416](https://github.com/DetweilerRyan/split/issues/416)).
- **It finds a layer over the page by the marker the tap guard reads, `cover`,** which already means that, and which a sheet keeps until it has gone.
  - **Option not taken: each sheet telling the page it's up.** Every layer would need the context, and one that forgot would let rows move under it.

## Known limits

- **A press can land too late to hold a change back.** Once React has asked for a view transition, nothing takes it back, and the rows move 15 to 30 ms later. A row can then move under a finger that lands in between, and the press can act on it. That's the tap guard's to stop ([#527](https://github.com/DetweilerRyan/split/issues/527)).
- **A list inside a sheet shows no change to what's listed while the sheet is up.** The rule asks whether a layer covers the page, not what the list is in. No sheet holds one yet. Reopen when one should.
- **In WebKit, a row removed above the screen moves the page when the person is within a row of its end.** The browser shortens the scroll before it anchors. Checked in Playwright's WebKit on 2026-12-23.
