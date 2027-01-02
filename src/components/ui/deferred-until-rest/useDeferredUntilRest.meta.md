# `useDeferredUntilRest`: reasons and sources

Why [`useDeferredUntilRest`](useDeferredUntilRest.readme.md) and `pageRest` are built as they are. Read this only when changing or questioning either.

"Both browsers" means Playwright's Chromium and WebKit, on Linux.

## Why a change waits

React's `<ViewTransition>` and `useDeferredValue` do the rest. Nothing in React holds a change back while the page is in use.

- **It waits for a finger to lift,** since a row that moved would send the tap to its neighbour.
- **It waits for a scroll to end.** On iOS, starting a view transition stops a scroll in progress ([WebKit bug 288795](https://bugs.webkit.org/show_bug.cgi?id=288795), still new when read on 2026-12-23). In both browsers, a scroll during one left the rows lagging behind the page, on 2026-12-23.
- **It waits for a sheet to go,** since a view transition draws the rows over it.
  - **Option not taken: giving the sheet a transition name.** On 2026-12-23, that kept the rows under it in Chromium, but not in WebKit.

## When a change shows

- **Plain logic decides, with no DOM and no React:** `page-rest/internal/restOfPage.ts` whether the page is at rest, and `internal/shownItems.ts` what a list then shows. Each way of getting stuck, and each mix of reasons to wait, is then a test with no browser.
- **It decides again until the change is drawn, not once.** React holds a change back while another transition plays, and a finger can land in that time.
- **Only a change to who's listed waits.** A total that lags is wrong; a row that lags is only late.
- **One function works out who was listed, from the items themselves.** A change that says what the person did could then replace it.
- **A removed row's place closes at once.** [Layout and motion's sidecar](../../../../docs/user-experience/layout-and-motion.meta.md#what-may-move) has the reason, and the gap that lost.
- **It has no say over what counts as loading,** so the room's first answer to a saved copy plays like any other change.
  - **Option not taken: a `loading` prop that shows such a change at once.** It was one more rule for every screen to pass on.
  - **Option not taken: Suspense.** It would hide the names a saved copy already shows.
  - **Cost:** several rows can move at once just after a room opens.

## How it plays

- **It's a hook that draws nothing,** so each screen keeps its own markup.
  - **Option not taken: a list component.** It needed props for the element, the heading, the empty words and the rows, so each screen's markup had to fit it.
  - **Cost:** each screen repeats the same `<ViewTransition>` props.
  - **Reopen when:** a third screen repeats them.
- **A change that's due goes through `useDeferredValue`.** React animates a `<ViewTransition>` only in a transition, and an update read through `useSyncExternalStore` can't be one.
- **What an item says goes around the deferred value.** On 2026-12-23, a changed total alone that went through it started a view transition of about 0.3 s. The tap guard refuses taps while one plays.
  - **Cost:** the hook keeps each item's last words in state, so it needs items that stay the same objects.
- **Rows aren't wrapped in `memo`.** React counts a row as changed when it changes the page, not when it renders again. With React 19.3.1 on 2026-12-23, a row given a new handler on every render played nothing as another came.
- **The element inside each `<ViewTransition>` is square,** since React counts a rounded one beside a row that moved as changed. It may clip what it holds.
- **It isn't for a list of hundreds.** With 300 `<ViewTransition>`s, moving one blocked the page for 2 to 3 seconds ([react#38444](https://github.com/facebook/react/issues/38444), opened 2026-11-29, still open when read on 2027-01-02).

## When the page is at rest

- **The root provides it, through a context.** It's a fact about the page, and every screen between would otherwise pass on a scheduler it doesn't use.
- **Fingers are counted from touch events, and pens and mice from pointer events.** The browser cancels a finger's pointer as it starts to scroll, with the finger still down. A pen may send no touch events at all ([#512](https://github.com/DetweilerRyan/split/issues/512)).
- **Only the last pen or mouse pressed is followed.** A pen gets a new id each time it comes near. One whose lift was never heard would otherwise keep the page from rest for good.
  - **Cost:** with a mouse button and a pen down together, the page is at rest once the later one lifts.
- **A press ends at its click, or 150 ms after the lift when none comes.** A change that showed between the two could move a row out from under the tap. A drag makes no click, and nor does a tap the tap guard stops.
- **A scroll ends by itself once the page hasn't moved for a while, whatever the browser says.** In both browsers on 2026-12-23, a page that changed under a scroll got its last `scroll` after its `scrollend`, or no `scrollend` at all. The room does this as it hides behind another page.
  - **Option not taken: `scrollend` alone.** A list then showed no change until the person next scrolled.
  - **Cost:** a pen that sends no touches, held still for over a second in the middle of a scroll, counts as at rest. A row can then move under it.
- **That wait is 1000 ms where the browser has `scrollend`,** longer than any pause within a scroll. On 2026-12-23, 150 ms ended a scroll the browser hadn't finished.
- **It's 150 ms where the browser has none,** as Safari before 26.2. Every scroll there waits this long, so it's short.
- **It lays nothing out as the page scrolls.** In WebKit, that turns the page's scroll anchoring off for good ([#416](https://github.com/DetweilerRyan/split/issues/416)).
- **It finds a layer over the page by `cover`, the marker the tap guard reads.** That already means a layer over the page, and a sheet keeps it until it has gone.
  - **Option not taken: each sheet telling the page it's up.** Every layer would need the context, and one that forgot would let rows move under it.

## Known limits

- **A press can land too late to hold a change back.** Once React has asked for a view transition, nothing takes it back. On 2026-12-23, the rows moved 15 to 30 ms later. A row can move under a finger that lands in between, and the press can act on it. That's the tap guard's to stop ([#527](https://github.com/DetweilerRyan/split/issues/527)).
- **A list inside a sheet shows no change to who's listed while the sheet is up.** The rule asks whether a layer covers the page, not what the list is in.
  - **Reopen when:** a sheet should hold one.
- **In WebKit, a row removed above the screen moves the page when the person is within a row of its end.** The browser shortened the scroll before it anchored, on 2026-12-23.
