# `useRetained`

[`useRetained.ts`](useRetained.ts) gives a component a cached value that stays alive while the component shows it. Once nothing shows it, the cache rests the value and later disposes of it. The room screen uses it for its live room connection.

## The problem it solves

Some cached values hold something open, such as a connection or a subscription. While a screen shows the value, it must stay open; once no screen does, it should close, though not at once, so going back is quick. A count of the screens that hold it does that, but React breaks a count kept naively:

- **A render can end without a commit.** It may suspend, run twice under Strict Mode, or belong to a transition React abandons. Such a render runs no effect and no cleanup, so a value it held could never be released.
- **The value can be dropped between a render and its commit,** if its delay ends just then. The component must then show the value the cache loads again, not the dropped one.

`useRetained` counts a screen only once it commits, and leaves a value no screen has committed to the cache's own delays.

## How to use it

```tsx
function ChannelView({ channels, channelId }: ChannelViewProps) {
  const channel = useRetained(channels, channelId);
  return <MessageList channel={channel} />;
}

// In the root: one cache for the page, the view inside a Suspense boundary.
<Suspense fallback={<Spinner />}>
  <ChannelView key={channelId} channels={channels} channelId={channelId} />
</Suspense>;
```

- **Pass** the cache, as `RetainedValues`, and the key to show. **You get** the value. The component suspends until it loads, and an error boundary gets its load's error.
- **It guarantees:**
  - the value is retained from the component's commit until it unmounts or its key changes, and never during a render;
  - a render that never commits retains nothing, so its value goes when the cache's delays end;
  - if the cache dropped the value a render read before the component committed, the component renders again with the one the cache loaded in its place.
- **The cache must keep this contract,** which `RetainedValues` types:
  - `read(key)` returns the key's value, loading it if need be, without retaining it, and returns the same promise each time while the cache keeps it;
  - `retain(key)` does the same, and keeps the value until its `release` is called; a second `release` does nothing;
  - a value nothing retains goes on its own, after a delay.
- **[`createRetainedCache`](../../../../src/utils/retainedCache.ts) keeps it.** Make one per kind of value in a composition root, with its delays in `config` and its loader and scheduler in `deps`. Each value's load says how to rest, wake and dispose of it, and when it's idle.
- **Give the component `key={key}`** when what it builds from the value must start afresh for each key, as the room's root does for each room. Without one, the hook still retains the new key and releases the old one when the key changes. To rebuild something for a new value without remounting, use [`useBuiltFor`](useBuiltFor.ts).

## Rules

- **Read a retained cache's values only through `useRetained`** in a component. A `read` alone retains nothing, so its value can go while it's shown.
- **Never call `retain` during a render.** A render that doesn't commit can't release it.
- **Pass the cache down from a composition root,** and make it once for the page. A cache made in a component, or per render, shares nothing and lets nothing go.
- **Render the component inside a `Suspense` boundary and an error boundary.**

## Code design principles

- **[Composition roots](../../../../docs/engineering/composition-roots.md):** the root makes the cache, with its delays as `config` and its loader and scheduler as `deps`, and passes it down. The hook receives it and names no global.
- **[Deep modules](../../../../docs/engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour):** callers see `read` and `retain`, and the hook sees nothing else. Loading, resting, waking, disposal and their delays stay behind them.
- **[Core and shell](../../../../docs/engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it):** the hook is shell. It takes the cache as an argument, declared in its own terms as `RetainedValues`, so its tests pass a fake or a cache over controlled loads.
- **[Dependency direction](../../../../docs/engineering/dependency-direction.md):** the cache is in `src/utils/`, with no React, and imports only `src/utils/`. The React half stays in `app/`, beside its user, as [code layout](../../../../docs/engineering/code-layout.md) says.
- **[React's hooks](../../../../docs/engineering/react.md#hooks):** one concern, retaining a cached value, with the outside effects passed in.

## How it's tested

- **[`useRetained.browser.test.tsx`](useRetained.browser.test.tsx)** renders the hook in a browser, under Strict Mode and Suspense. It covers an entry that starts unretained, coming back within the delays, an abandoned transition, a value dropped before the commit, and a key that changes and comes back.
- **[`useBuiltFor.browser.test.tsx`](useBuiltFor.browser.test.tsx)** drops a value between a render and its commit through the real cache, and checks what's built from it is built again.
- **The cache's own tests,** [`retainedCache.test.ts`](../../../../src/utils/retainedCache.test.ts) and [`retainedCache.property.test.ts`](../../../../src/utils/retainedCache.property.test.ts), check its contract on a fake scheduler.

## Changing this document

Why the hook works this way, its sources, its known gaps and the generalizations considered are in [useRetained.meta.md](useRetained.meta.md). Read it only when changing or questioning the hook.
