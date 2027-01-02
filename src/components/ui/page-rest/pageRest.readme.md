# `pageRest`

[`pageRest.ts`](pageRest.ts) says whether the page is at rest: nobody touches or scrolls it, and nothing covers it. Code that moves what's on the page asks it first, so nothing moves under a finger. [`useDeferredUntilRest`](../deferred-until-rest/useDeferredUntilRest.readme.md) asks it for a list.

## How to use it

A composition root makes one from the page and the app's scheduler, and provides it:

```tsx
const pageRest = createPageRest(document, scheduler);

<PageRestContext value={pageRest}>
  <Library />
</PageRestContext>;
```

Below the root, `usePageRest()` returns whether the page is at rest now, and renders again when that changes. It throws without a provider. Every story has one, from [`.storybook/preview.ts`](../../../../.storybook/preview.ts).

## What counts as at rest

The page isn't at rest while:

- a finger, a pen or a mouse's main button is down;
- the tap one of them made may still be landing;
- the page scrolls, until the browser says it has ended or the page hasn't moved for a while;
- a layer marked `data-tap-layer="cover"`, such as a sheet, covers it, until that layer has gone.

It listens to the page only while something asks.

## In a test

- **Give a component a fake page with `fakePageRest()`,** from [`pageRest.testing.tsx`](pageRest.testing.tsx). Its page is at rest until `touched()`, and again once `letGo()`. Render in its `wrapper`.
- **Provide the real one with `providing(pageRest)`,** from the same module, when the test needs the real page.
- **Put fingers and scrolls on the real page** with [`pageRest.page.testing.ts`](pageRest.page.testing.ts).
- **Hold or time the browser's own scrolling in a motion test** with [`pageRest.motion.testing.ts`](pageRest.motion.testing.ts).

## Changing this document

The reasons for its design are in [pageRest.meta.md](pageRest.meta.md). Read it only when changing or questioning `pageRest`.
