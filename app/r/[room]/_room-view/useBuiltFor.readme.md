# `useBuiltFor`

[`useBuiltFor.ts`](useBuiltFor.ts) builds something from a value once, keeps it while the value stays the same, and builds it again when the value is replaced. The component stays mounted. The room's root uses it to build its wiring for the room's provider.

## The problem it solves

A component often builds objects from a value it received, such as services bound to a connection, and passes them down. Those objects must keep one identity while the value does, or every child that depends on them re-renders or re-runs its effects. When the value is replaced, they must be built again for the new one, or children keep using the old one.

Remounting with `key` rebuilds everything, but throws away the component's other state and its children's. `useMemo` looks right, but React may discard its cache, so it can't promise one identity. `useBuiltFor` keeps what it built in state, which React keeps, and rebuilds it during the render where the value changed.

## How to use it

```tsx
function InboxRoot({ mailbox }: InboxRootProps) {
  const services = useBuiltFor(mailbox, (shown) => ({
    unread: unreadCounter(shown),
    composer: composerFor(shown),
  }));
  return <Inbox services={services} />;
}
```

- **Pass** the source value, and a function that builds from it. **You get** what it built.
- **It guarantees:**
  - the result keeps one identity for as long as the source is the same, compared with `===`;
  - when the source changes, it builds again in the same render, so no render shows a result built for the old source;
  - `build` is called only on the first render and when the source changes. A new `build` function on each render doesn't rebuild.
- **Pair it with [`useRetained`](useRetained.readme.md)** when the source is a retained value. `useRetained` can replace the value its render read, and `useBuiltFor` then builds for the new one.
- **Use `key` instead** when the whole subtree should start afresh for each source, such as one component per room. Use `useBuiltFor` when the component's own state, or its children's, should survive the change. The room's root uses both: `key={roomId}` for each room, and `useBuiltFor` for a provider replaced within one room.

## Rules

- **Keep `build` pure.** React may call it more than once, such as twice under Strict Mode, and throw a result away. It may create plain objects and functions, but not open a connection, subscribe, start a timer or write anywhere. Do that in an effect, or in what the source already is.
- **Let `build` close over values that last as long as the component,** such as the services a root passes down. A value that changes between renders without the source changing isn't picked up until the source changes.
- **Pass a source whose identity changes exactly when it's replaced,** such as an object from a cache. A source rebuilt on every render, such as an object literal, rebuilds on every render.

## Code design principles

- **[Contained state](../../../../docs/engineering/code-design-principles.md#2-contained-state-keep-state-minimal-immutable-and-contained):** what's built is a cached copy derived from its source, kept because readers need a stable value, and rebuilt whenever the source changes.
- **[Composition roots](../../../../docs/engineering/composition-roots.md):** it lets a root build each `deps` object once and keep its identity, as composition roots ask, even when the root's value is replaced.
- **[Deep modules](../../../../docs/engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour):** one call hides the state, the comparison and React's render-time update.
- **[React's hooks](../../../../docs/engineering/react.md#hooks):** one concern, keeping what's built in step with its source.

## How it's tested

[`useBuiltFor.browser.test.tsx`](useBuiltFor.browser.test.tsx) renders it in a browser, under Strict Mode, with the React Compiler as the app uses it:

- it keeps what it built while the source stays the same, and calls `build` once;
- it builds the room's wiring again when the real retained cache drops the room between a render and its commit, and `useRetained` gives the room loaded in its place.

## Changing this document

Why the hook works this way, its sources, the options not taken and its known limits are in [useBuiltFor.meta.md](useBuiltFor.meta.md). Read it only when changing or questioning the hook.
