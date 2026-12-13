# Composition roots

What a composition root passes down to the code below it, and what that code may import. [_Core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) defines a root and dependency inversion. [React](react.md#containers) and [Next.js](nextjs.md#composition-roots) say which files are roots.

## What a root passes down

- **Below a root, receive what the code needs from the root:** configuration, services, plain data and handlers, and any collaborator it takes as a parameter.
- **Pass plain data and handlers as plain props or arguments.**
- **Use the framework's own way of passing values down only where its guide allows.** [React](react.md#browser-apis) keeps a context for a platform capability.
- **Give a configuration value, service or collaborator passed in no default.** Whoever calls the code passes it in; below a root, that's the root.
- **Keep `config`, `deps` and a container's `slots` apart.**
- **Have the root build each `config` and `deps` object it passes once,** so each keeps one identity.
- **Below a root, code may build a hook's or function's `config` or `deps` from members it was given,** on every render if need be.
  - **For a child component, take the child in first,** as [_earned complexity_](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it)'s "pass a child in rather than a dependency through" says.
  - **Where a component must still carry a child's dependency, pass on what it was given,** typed in its own terms. Don't build the child's object.
- **In a hook or effect, depend on a `config` or `deps` object's members, never on its identity.** Destructure it, and list the members in an effect's dependencies. Wrong: `useEffect(…, [deps])`.
- **Pass an environment setting that isn't a configuration value, such as a server's URL, as plain data.** A root reads it, as [Next.js](nextjs.md#composition-roots) says. A configuration value read from the environment is still configuration.

### Configuration: `config`

`config` is injected configuration: the root passes the values in.

- **A configuration value is a limit, size, duration or threshold that could be set differently.**
- **Fixed wording isn't configuration,** and nor is an invariant of a module's own logic used inside that module.
- **Below a root, neither import a configuration value nor hard-code one,** even from `src/domain/` or in the module itself.
- **Take one configuration value as a plain prop or parameter,** or in a `config` object.
- **Take two or more in one `config` object,** as a component's `config` prop, or a hook's or function's `config` argument.

```tsx
// Wrong: the banner imports its limits, so a test can't show it with others.
import { MAX_GUESTS, MIN_NIGHTS } from '@/domain/booking/limits';
function GuestBanner() {
  return (
    <p>
      Up to {MAX_GUESTS} guests, for {MIN_NIGHTS} nights or more.
    </p>
  );
}

// Right: the banner declares its config, and the root builds it once and passes it down.
type GuestBannerConfig = { readonly maxGuests: number; readonly minNights: number };
function GuestBanner({ config }: { readonly config: GuestBannerConfig }) {
  return (
    <p>
      Up to {config.maxGuests} guests, for {config.minNights} nights or more.
    </p>
  );
}
```

### Services: `deps`

`deps` are dependency injection: the root passes services in. The code still declares their types in its own terms, which is what inverts them.

- **A service is a store, scheduler, clipboard, clock, fetcher or other effect passed in.**
- **Count members that read, write or follow one resource as one service,** such as a store's snapshot and its subscription.
- **Take one service as a plain prop or parameter,** or in a `deps` object.
- **Take two or more in one `deps` object,** as a component's `deps` prop, or a hook's or function's `deps` argument.
- **Declare each service's interface in the code's own terms,** as _core and shell_ says.

```tsx
// Wrong: the services are loose props among the data, so nothing marks what a test fakes.
function SeatPicker({ seats, store, clock }: SeatPickerProps) {}

// Right: the picker declares its deps, and the root builds them once and passes them down.
type SeatPickerDeps = {
  readonly store: { readonly holdSeat: (id: SeatId) => void };
  readonly clock: { readonly now: () => number };
};
type SeatPickerProps = { readonly seats: readonly Seat[]; readonly deps: SeatPickerDeps };
function SeatPicker({ seats, deps }: SeatPickerProps) {}
```

### Collaborators and React's `slots`

- **A collaborator the code receives is a parameter it declares in its own terms,** as [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says.
- **In React, a container receives the components it renders through `slots`.** Slots are dependency inversion: the container declares their props, and the root chooses the concrete components. [React](react.md#containers) says how.

## Our own layers and libraries

- **Our own layers are `src/sync/`, `src/services/`, and service modules.** A service module is a module under `app/api/_<name>/` that holds state or does I/O.
- **Put only service modules under `app/api/_<name>/`.** Every module there counts as one. A pure module two routes share goes where [Code layout](code-layout.md#where-a-module-goes) says.
- **For an effect, store or service, import no value or type that implements it from our own layers.**
- **Nor from a library that does I/O, storage, network, time or randomness.**
- **Let an adapter, the module that implements an effect, import that effect's library.** Code that uses the adapter declares its own interface.
- **Count as the room's storage adapter the modules in `src/sync/` that encode or read the room's shared document,** since they implement its storage.
- **Keep a pure function that code below a root needs out of our own layers.** Put it where [Code layout](code-layout.md#where-a-module-goes) says:
  - in `src/utils/` if it knows nothing about receipts, money or rooms;
  - in `src/domain/` if it's a business rule;
  - otherwise beside the code that uses it.
- **A predicate that classifies a service's own errors is part of that service's interface,** not a standalone pure function. It stays with the service, and the root passes it as a member of the interface.

## The strict import rule

- **Below a root, anywhere in `app/` and `src/` outside our own layers, import nothing from our own layers, values included.**
- **A [composition root](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) isn't below one,** so the rule doesn't reach it.
- **Nor does it reach a container's `<Name>.slots.tsx` under `app/`,** the module that renders its real components for its root, as [React](react.md#containers) names it.
- **Tests, stories and test helpers are exempt.** They arrange cases with the real store, as a root does.
- **Import a root only from another root, a test or a story.** A root here is a route, page, layout or `*.root.tsx` under `app/`. A setup file or another tool entry point imports none. A root may hand our own layers to what it imports, never to what imports it.
  - Wrong: a component importing a helper that a `.root.tsx` exports, built on `src/sync/`.
  - Wrong: naming a component `.root.tsx` so it can re-export `src/sync/` to the components that import it.
- **`npm run lint` checks these rules,** as [Dependency direction](dependency-direction.md#the-rules) says. It covers all of `app/` and `src/` apart from our own layers, so no other folder can pass them on. It knows each exempt file by its name alone, and lists no file.
  - **A file below a root that imports our own layers takes what it needs from the root instead.** Don't give it an exempt name unless it is what the name says.
  - Wrong: renaming a hook that fetches a receipt's history to an exempt name, so it can keep importing the sync layer's fetcher. It takes the fetcher as an argument, declared in its own terms, and the root passes it.
- **Put a hook where [Code layout](code-layout.md#where-a-module-goes) says,** not in our own layers.

## Changing this document

The owner's decisions behind these rules, and their sources, are in [composition-roots.meta.md](composition-roots.meta.md). Read it only when changing or questioning a rule here.
