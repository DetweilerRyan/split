# `pageRest`: reasons and sources

Why [`pageRest`](pageRest.readme.md) is built as it is. Read this only when changing or questioning it.

"Both browsers" means Playwright's Chromium and WebKit, on Linux.

## When the page is at rest

- **Plain logic decides, with no DOM and no React,** in `internal/restOfPage.ts`. Each way of getting stuck, and each mix of reasons, is then a test with no browser.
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
