# React

How a React component or hook is written, wherever it runs. It says who places a component and how it looks, and how a container takes the components it renders. It says what a hook takes, and how client code reaches the browser. It also says how the code design principles apply to a component. Tests of components and hooks follow [Component and hook testing](testing/component-and-hook-testing.md). Where code runs, and how Next.js's own APIs are used, is in [Next.js](nextjs.md).

Each section says where it applies:

- **[Components](#components) and [Code design principles](#code-design-principles) apply to server and client components,** except a line marked _(client)_, which applies to client components only.
- **[Hooks](#hooks) and [Browser APIs](#browser-apis) apply to client code only,** since a server component can't, as [Server and client code](nextjs.md#server-and-client-code) says.

## Components

Server and client components, except a line marked _(client)_.

### Layout

Who decides where a component sits, and who decides how it looks. A component that's placed by its caller can be reused anywhere, and its caller can arrange the page without editing it.

- **The caller places the component.** The caller owns what acts on the component from outside:
  - margin;
  - position, such as `sticky`, `absolute` or `fixed`, and its offsets;
  - width and height against the parent, such as `max-w-*` or `mx-auto`;
  - its properties as a grid or flex item, such as `col-span-*`, `self-*`, `order-*` or `grow`;
  - whether it shows at all.
- **The component owns what's inside its border:** its look, its padding, and its root's whole `display` value. A root's `flex` or `grid` arranges the component's own children.
- **Hide a component with `hidden`,** or a responsive form such as `max-md:hidden`. Never pass a component another `display` value: it replaces the component's own and breaks how it lays out its children.
- **Give a component a variant** when it must sit differently, such as inline. The caller then chooses the variant, not a `display` class.
- **When a caller places a component, take its classes as an optional `className`,** and merge them into the root last, with `mergeClasses` from `src/utils/`:

  ```tsx
  <section className={mergeClasses('card p-4', className)}>
  ```

- **Let an overlay place itself.** A dialog or a toast is fixed to the viewport, so it takes no `className` for placement.
- _(client)_ **Render a dialog only while it's open or leaving,** so its state resets once it's gone.
  - **A dialog that animates out takes `open` and `onGone`.** Set `open` to `false` when it closes, and stop rendering it in `onGone`.
  - **Never mount one with `open={false}`.**
  - Wrong: `<NoteDialog open={isNoteOpen} … />`, rendered all the time.
  - Wrong: `{noteShown && <NoteDialog open … />}` with no `onGone`, which unmounts it before it has left.
- _(client)_ **Build [Feedback and states](../user-experience/feedback-and-states.md#interrupting)' question before losing typed text with a dialog's `discardWarning`,** such as for a long typed note.
- _(client)_ **Make every way the dialog or sheet closes ask through `discardWarning`, a swipe included.**
- **Line a full-width component's content up with the page through the `page-column` class.** It sets the page's content width, centring and side padding in one place. The component's border and background still span the page.
- **A container places the slots it renders.** It places each with its own wrapper's spacing, or with a `className` it passes where a wrapper can't, such as making a slot sticky. [Containers](#containers) says how a container's slots work.

### Motion

How motion is written. [Layout and motion](../user-experience/layout-and-motion.md#animation) says which motion to use.

- **Write each spring as a `--ease-spring-<speed>-<kind>` token in `app/index.css`'s `@theme`,** holding a CSS `linear()` curve, such as `--ease-spring-fast-spatial`.
- **Give each spring a matching duration token,** the time it takes to settle within 1%, such as `--duration-spring-fast-spatial`.
- **Generate each curve from its spring's stiffness and damping,** and write those two values in a comment beside the token.
- **Write reduced motion in one `@media (prefers-reduced-motion: reduce)` block.** Zero the spatial tokens' durations there, and point the effects tokens at the fast effects spring's curve and duration.
- **Use the `linear()` tokens for motion that neither a drag nor the page's scrolling drives.**
- **Open or close a scroll-snapped sheet with smooth scrolling.**
- **Animate a thrown element that scrolling doesn't drive with a small per-frame spring,** or Web Animations keyframes generated on release. Use no library for it.
- **Make that spring's movement instant under reduced motion.**
- **Under reduced motion, scroll a scroll-snapped sheet open or closed instantly.**
- **Write pointer-tracking code only for a drag scrolling can't drive.**
- **Draw a list others can change from [`useDeferredUntilRest`](../../src/components/ui/deferred-until-rest/README.md),** in the screen's own markup, as its readme says.
  - Wrong: `<VoucherList items={vouchers} heading={…} whenEmpty={…} renderItem={…} />`, a component that draws the list, its rows and its heading for the screen.
- **Animate with `transform` and `opacity`,** not with properties that change the layout, such as `height` or `top`.
- **Let a contained move that Layout and motion allows ease its own `width`.**

### Taps

When a control takes a tap is the app's tap guard's to decide, as [Layout and motion](../user-experience/layout-and-motion.md#when-a-control-takes-a-tap) asks. [Its readme](../../src/components/ui/tapGuard.readme.md) says how to use it.

- **Mark a layer with `data-page-layer`** when it covers the page, such as a sheet's panel, or appears without the person's action, such as a toast. [Its readme](../../src/components/ui/page-layer/README.md) says how.
- **Never hold a control's taps with a timer, a flag or a `pointer-events` style of its own.** Add the case to the guard instead.
  - Wrong: a toast that keeps a `takesTaps` state, sets it after 500 ms, and sets `pointer-events: none` until then.
- **Act on `click`, never on press or lift events,** such as `pointerdown`, `pointerup`, `mousedown`, `touchstart` or `touchend`. The guard stops only a held press's click.
  - Wrong: `onPointerUp={claim}` on a row, which a tap the guard ignores still reaches.
- **Give anything tappable a control's element or role,** such as a `<button>`, a link, or `role="button"`. The guard holds only what it counts as a control.
  - Wrong: `<div onClick={claim}>` with no role.
- **Style a press with `active:` on the control itself,** which skips a control whose press the guard ignores. `group-active:`, `peer-active:`, `[&:active]:` and an ancestor's `active:` don't skip it.

### Containers

A container is a component whose job is wiring: it renders components a caller passes in. A client container may also call hooks; a server one only places element slots. So [Collaboration testing conventions](testing/collaboration-testing-conventions.md) say when it earns a collaboration test and how to invert its dependencies. These rules are those conventions for React.

- **Take what the caller passes in through a `slots` prop,** as MUI names such a prop.
- **Make a slot an element,** typed `ReactNode`, when the container only places what the caller rendered, or decides only whether to show it. It's the least powerful seam, as the conventions' [least power rule](testing/collaboration-testing-conventions.md#when-a-collaboration-test-earns-its-cost) asks.
- _(client)_ **Make a slot a render function** only when the container renders the component with props it computes. Type it as a function of only those props, such as `(props: { readonly title: string; readonly onShare: () => void }) => ReactNode`.
- _(client)_ **A render function only returns elements of components defined outside it, and calls no hooks.** The container may call it conditionally, and the React Compiler may skip a call, so a hook inside it breaks React's rules of hooks. A component created inside it would remount on every render, losing its state.
- _(client)_ **Call hooks directly, and let them run for real.** React's rules forbid passing a hook around as a value, so a hook is something the code can't take as a parameter. [Component and hook testing](testing/component-and-hook-testing.md) says how each hook is tested.
- **For a store, service or collaborator the container hands on to a module in another file, declare its type in the container's terms.** That module may be a hook, a function or the component that fills a slot. [_Earned complexity_](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) says how, and what counts as handing it on.
  - **Do this in `deps` and in a plain prop alike.**
- **For a store, service or collaborator the container only calls, [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says which types it may use.**
- **Name a container `<Name>.tsx`, and its composition root `<Name>.root.tsx`,** exporting `<Name>Root`. The root is the container's only caller.
- **Give `.root.tsx` only to a container's composition root, or to a module that is part of a root's wiring and that only roots import.** It and `.slots.tsx` mark a root's modules only under `app/`.
- **Render the real components in the composition root,** or in `<Name>.slots.tsx`, a module only [the app's roots](composition-roots.md#the-strict-import-rule) and stories import, which names no global. `npm run lint` refuses any other importer. Render them as element slots or, in client code, in render functions. Add there any props the container doesn't compute, so the container's slot types needn't list them.
- _(client)_ **Bind a nested container in its slot's render function.** Render it with the props the outer container passes, plus its own slots and dependencies, such as `(props) => <Nested {...props} deps={nestedDeps} slots={nestedSlots} />`. A nested container has no root file: its parent's root binds it.
- _(client)_ **A container may import a context that a slot's component reads,** to provide it. It may import it from the component's own module, since the context doesn't fill the slot.
- _(client)_ **A browser API the container uses or hands to its hooks or slots is one of its services,** such as the clipboard. Its composition root binds it, or calls an adapter's factory with it, as [Browser APIs](#browser-apis) says. A capability the root provides through a context isn't in `deps`.
- **Test the timing a configuration value sets with a fake scheduler,** such as how long a toast shows.

A container's store, typed as [core and shell](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks:

```tsx
// Wrong: the container's store is typed by the sync layer's store, which it imports.
import type { LibraryStore } from '@/sync/libraryStore';
type ShelfDeps = { readonly store: Pick<LibraryStore, 'subscribe' | 'getSnapshot' | 'lendBook'> };

// Right: the container declares the store it's passed, and its composition root passes the
// real one.
type ShelfDeps = {
  readonly store: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly getSnapshot: () => Shelf;
    readonly lendBook: (bookId: BookId, readerId: ReaderId) => void;
  };
};
```

## Hooks

Client code only.

- **Write a React hook for one concern.** It takes the outside effects and browser state it uses as arguments, so its test can pass fakes. Examples are the room's provider or store, a fetcher, a scheduler, or a browser API its composition root passes. A platform capability a root provides through a context is the exception, as [Browser APIs](#browser-apis) says. That's stricter than [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it)'s rule for code that decides: a hook takes them even when it only wraps the provider. Pure functions, such as the domain's, it calls directly. A component composes the hooks and renders.

## Browser APIs

Client code only.

How a component or hook reaches the browser. Only a composition root names a browser global, as [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says, and `npm run lint` checks it. [Next.js](nextjs.md#composition-roots) says which files are roots.

- **Use `next/navigation` for the URL,** as [Next.js](nextjs.md#routing-and-the-url) says.
- **Read browser state that changes outside React with `useSyncExternalStore`, never during render.** Give it a server snapshot, for the server's render and for hydration.
- **Bind each other browser API in the composition root,** such as storage, the clipboard, page lifecycle events or a confirm dialog.
- **Pass it down as a service by default,** as [Composition roots](composition-roots.md#services-deps) says.
- **Provide it through a React context only when all three of these hold:**
  - it's a platform capability, not room state;
  - it would pass through two or more components that don't use it;
  - a composition root provides it.
- **Give that context no working default.** Its default is `null`, and its hook throws, saying no provider gave it.
- **Pass the global itself, or the object it belongs to,** when the code only calls it. Don't wrap it in a one-line adapter.
- **Write an adapter only when it adds logic,** such as combining two events into one.
  - **Make it a factory** that takes the narrowest object the global belongs to, such as `createOnlineStatus({ navigator, window })`.
  - **Let the root call it with the real object,** which keeps `this` bound. A test passes a plain object.
  - **Place it as [Code layout](code-layout.md#where-a-module-goes) places any module:** beside its one user, until a second folder uses it.
- **Take a scheduler for timers,** so a test passes a fake it advances by hand.
- **Read the viewer's locale and time zone from the context the root provides,** such as with `useViewerLocale()`, and format money and times in them. `npm run lint` refuses a format given none.

## Code design principles

Server and client components, except a line marked _(client)_.

How each of the [code design principles](code-design-principles.md) applies to a component. The principles say why; this says what they mean for a component.

- **[Core and shell](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it):** a component is shell.
  - **Read a business result from the domain,** such as a share or a total, rather than computing it in the component.
  - _(client)_ **Keep a decision about the UI only,** such as whether a dialog is open, in the component or hook. If it's more than wiring, write it as a pure function beside them.
  - **Take configuration, services and slots as [Composition roots](composition-roots.md) says.**
- **[Contained state](code-design-principles.md#2-contained-state-keep-state-minimal-immutable-and-contained):**
  - _(client)_ **Derive a value from props or the snapshot during render.** Don't copy it into `useState`, which then drifts from its source.
  - _(client)_ **Read the room's data through the store's snapshot,** never a copy held in the component.
  - _(client)_ **Keep UI state in the lowest component that uses it,** and lift it only when a sibling needs it too.
  - **Type props `readonly`,** and never change a prop or the snapshot in place.
- **[Least power](code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job):**
  - **Prefer an element slot to a render function,** as [Containers](#containers) says.
  - **Prefer a `className` to a variant** where the caller only places the component, as [Layout](#layout) says.
  - **Choose what to render with JSX conditions, or a `switch` over a union.** Don't look up a component in a table by key.
  - **A `switch` that only picks a class string** may become a table of plain values.
- **[Earned complexity](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it):**
  - **Add a prop, variant or slot when a current caller needs it,** not one you expect.
  - **Render the real components until a collaboration test earns slots,** as [When a collaboration test earns its cost](testing/collaboration-testing-conventions.md#when-a-collaboration-test-earns-its-cost) says.
  - **Take an element, or `children`, for content a component only places,** such as an editor it shows between two of its parts. That's plain composition, not a seam a collaboration test must earn.
  - **Keep a component beside its one user,** unless it's a generic UI primitive, and move it only as [Code layout](code-layout.md#where-a-module-goes) says.
- **[Deep modules](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour):**
  - **A component's interface is its props, the contexts it reads, and what the user sees and does.** Test it through those.
  - **Give each value a component reads a prop of its own,** such as a title, or a count it shows. A component that reads most of the snapshot, such as to compute the receipt's totals, takes the whole snapshot.
  - **Compute what a component shows inside it,** rather than in each caller, so its props stay few.
  - **Don't pass a `Pick` of the snapshot.** It narrows only the type: the component still gets the whole snapshot, and renders again whenever any of it changes.
  - **Remove a component that only forwards its props** to another, so callers use the one it wraps.
  - **A container wires, and a component presents.** Split a component when two people would ask to change it for different reasons, such as the receipt's rules and the screen's design.
  - **A fake in a slot keeps the contract the container relies on,** such as calling the handler it's given.
  - **Word a message the user sees as [Wording](../user-experience/wording.md#messages) says.**
- **[Honest types](code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen):**
  - **Write a component's states as a discriminated union prop,** not booleans and optional props that could contradict each other.
  - **Don't make a caller choose what a component does with a literal `true` or `false`.** Take a variant named by a union member, or write two components. A boolean passed through from data is fine.
  - _(client)_ **Parse what the user types where it enters,** in the form's handler, and pass the parsed value to the store.
  - **Take an amount or a rate in a text field with `inputMode="decimal"`,** not `<input type="number">`.
  - _(client)_ **Use a [`DecimalInput`](../../app/r/[room]/_room-view/DecimalInput.tsx) for one written as soon as the person leaves it.** A field in a form that's submitted reads its text on submit.
  - _(client)_ **Decode what's typed with `amountFromField` or `rateFromField`.**
  - **Never parse a value while a component or hook renders.** Take the value already decoded, from a prop or the snapshot. [`render/no-parse`](../../scripts/lint/render.readme.md) reports a parse call there.
  - **Show a value that didn't decode as its text, followed by [`UnreadableNote`](../../app/r/[room]/_room-view/UnreadableNote.tsx),** naming what it should have been, such as a website.
    - **Where space is tight, show the text alone.**
  - **Don't link or format a value that didn't decode.**
  - **You may format a parsed value for display in a component,** such as with `Intl.DateTimeFormat`.
  - **Type an optional prop as [Optional properties](types-and-schemas.md#optional-properties) says.**

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [react.meta.md](react.meta.md). Read it only when changing or questioning a rule here.
