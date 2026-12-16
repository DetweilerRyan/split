# Code design principles

Six principles for deciding how code is shaped here. Each says how to decide, with the reason, so it applies to cases nothing below names.

The principles are axioms: each reads on its own, without following a link. A principle may link to the documents that hold its detailed rules. Those documents link up to the principles they serve. When a topic document and a principle seem to disagree, follow the topic document's rule for the case it names, and raise the conflict with the owner.

Apply them to the code your task writes or changes. Don't reshape other code to fit them unless the task asks. Existing code may not follow them, so follow the principle, not the nearest example.

| #   | Name                                                                                        | Principle                                                  |
| :-- | :------------------------------------------------------------------------------------------ | :--------------------------------------------------------- |
| 1   | [Core and shell](#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) | Keep essential logic apart from the machinery around it    |
| 2   | [Contained state](#2-contained-state-keep-state-minimal-immutable-and-contained)            | Keep state minimal, immutable and contained                |
| 3   | [Least power](#3-least-power-use-the-least-powerful-construct-that-does-the-job)            | Use the least powerful construct that does the job         |
| 4   | [Earned complexity](#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it)       | Pay for complexity only when a use needs it                |
| 5   | [Deep modules](#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour)  | Give each module a small interface over a lot of behaviour |
| 6   | [Honest types](#6-honest-types-let-the-types-rule-out-states-that-cant-happen)              | Let the types rule out states that can't happen            |

Refer to a principle by its name.

## 1. Core and shell: keep essential logic apart from the machinery around it

Essential logic is the users' problem itself: how a receipt is split, rounded and totalled. Test it by asking whether the rule would exist with no React, no Yjs and no network. If it would, it's essential. The machinery around it, the UI, sync, storage and outside services, is still needed; it just isn't domain logic.

- **Write essential logic as pure functions over plain data, in `src/domain/`,** named in the domain's own words, such as receipt, item, claim, participant and share.
- **Keep effects in the shell, and decisions out of it where you can.** The shell reads and writes the outside world, and passes plain values to the code that decides. A decision that exists only because of the machinery, such as whether a dialog is open, stays out of `src/domain/`. If it's more than wiring, write it as a pure function beside the shell code that uses it.
- **Pass effects into the code that decides as arguments.** Pure logic then needs no fakes. The rest fakes, with plain objects, only the effects that can't run in a test. A [collaboration test](testing/collaboration-testing-conventions.md#collaboration-and-contract-tests) may also fake a collaborator that has contract tests, and a store or service that opens its effects itself. [Testing conventions](testing/testing-conventions.md#replacing-external-dependencies) says how.
- **Declare each dependency the code receives as an interface in its own terms** (dependency inversion), such as `{ readonly moveBooking: (id: BookingId, slot: TimeSlot) => void }`.
  - **Code inverts a dependency when it declares the dependency's interface in its own terms and imports nothing that implements it.**
  - **Write it in domain types.**
  - **Let the root pass in the implementation,** which fits through structural typing.
  - **Where it doesn't fit, write a small adapter in the root.**
  - **Hold only what the code uses** (interface segregation), such as `Pick<Clipboard, 'writeText'>` of a platform interface.
  - **A `Pick` of a type that implements the dependency, or one of its members by index, segregates without inverting.** Don't count it as inverted.
  - **Use a library's vocabulary types as the code's own terms.** They're its framework's or language's terms, such as an element, an event, a date or a schema's inferred type.
  - **Use a stable web-platform interface as the code's own terms too,** such as `Storage`, `Clipboard` or `Performance`, though it does I/O. A library's interface isn't exempt.
- **For an effect, store or service, [Composition roots](composition-roots.md#our-own-layers-and-libraries) says which layers and libraries count as implementing it.** They're our own layers, `src/sync/`, `src/services/` and `app/api/_<name>/`, and libraries that do I/O, storage, network, time or randomness.
- **Below a composition root, receive what the code needs from the root,** such as its configuration and services, as [Composition roots](composition-roots.md) says.
- **For a collaborator the code receives, import no value or type that implements it, from any module.** A collaborator is a module the code hands part of its job to, as [collaboration tests](testing/collaboration-testing-conventions.md#collaboration-and-contract-tests) define it. Its own type, such as `typeof InvoiceTable`, doesn't count as inverted.
  - **Receive a collaborator as a parameter only where a [seam that swaps a whole collaborator](#when-two-principles-pull-apart) is earned.** Otherwise call it directly.
  - **Don't import a component the code receives to render.** Declare the props it renders the component with in the code's own terms, with or without a collaboration test.
- **Invert across layers only, unless a collaboration test fakes a peer.** Within one layer, use its own types directly, such as `Pick<BookingStore, 'getSnapshot'>` beside the booking store. Outside [our own layers](composition-roots.md#our-own-layers-and-libraries), a store, service or collaborator passed on to another file is the exception, as [_earned complexity_'s interface ban](#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) says.
  - **Within a layer, import a pure function directly, unless a [seam](#when-two-principles-pull-apart) is earned to invert it.** Then take it as a parameter declared in the code's own terms.
- **Treat a deep module's internal layers as layers too,** once [_earned complexity_](#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) counts them.
- **Only a composition root names a global.** A root is where a program starts: an entry point, a request handler, a page the framework runs, or a [`*.root.tsx`](react.md#containers), the name React gives a container's root and the rest of a root's wiring.
  - **A global is anything the runtime gives every module:** the clock, randomness, timers, the network, environment variables, platform APIs, and the default locale and time zone.
  - **Leaving out a locale or time zone reads the runtime's default,** as an `Intl` format or a `toLocale*` call given none does. Pass the root's.
  - **An adapter over a global is a factory.** The root calls it with the global, so the adapter names none.
  - **Write an adapter only when it adds logic.** Otherwise the root passes the global itself, or the object it belongs to, since a one-line adapter is a pass-through _deep modules_ removes.
  - **Reading a global through `globalThis` or `self` still names it.**
  - **A test and a polyfill may name a global too.** A test arranges its case, and a polyfill's job is the global, so `src/polyfills/` is exempt.
  - **Where a global may be named, name one whose name reads like a local's through `window`,** such as `window.stop()` or `window.name`. A bare `stop()` with no local in scope calls the page's, so `npm run lint` refuses the bare name in every file.
  - **Test it by asking whether a test could pass a fake without replacing a global.**
  - **[React](react.md#containers) and [Next.js](nextjs.md#composition-roots) say which files are roots.**
- **A business decision your change adds or edits in a component or hook goes in the domain,** and the UI calls it.

```ts
// Wrong: the component works out the refund itself, skipping the domain's rounding in minor units.
const refund = (booking.priceCents * booking.refundPercent) / 100;

// Right: the component reads the domain's refund.
const { refundCents } = refundFor(booking, cancellationPolicy);
```

Here a hook and a row each declare what they call of a store:

```ts
// Wrong: the interfaces are the store's, so the hook and the row import the layer that
// implements them.
import type { BookingStore } from '@/sync/bookingStore';
type UseRebookingDeps = { readonly store: Pick<BookingStore, 'moveBooking'> };
function useRebooking(deps: UseRebookingDeps) {}
type BookingRowProps = { readonly onRename: BookingStore['renameBooking'] };

// Right: each declares what it calls, in domain types, and the root passes the store's methods.
type UseRebookingDeps = {
  readonly store: { readonly moveBooking: (id: BookingId, slot: TimeSlot) => void };
};
function useRebooking(deps: UseRebookingDeps) {}
type BookingRowProps = { readonly onRename: (id: BookingId, name: string) => void };
```

Where code goes is in [Code layout](code-layout.md), and what each layer may import is in [Dependency direction](dependency-direction.md). What a root passes down, and the strict import rule, are in [Composition roots](composition-roots.md). How to pass a fake in a test is in [Testing conventions](testing/testing-conventions.md#replacing-external-dependencies), and how to name the interface is in [Naming](naming.md#a-dependencys-type).

## 2. Contained state: keep state minimal, immutable and contained

Out of the Tar Pit argues that state is the biggest remaining cause of complexity in most large systems, so keep as little of it as the task allows, and keep the rest apart.

- **Don't store a value you can compute from other state.** Derive it where it's read. Keep a cached copy only when a reader needs a stable value or deriving it is too slow. Rebuild it from its source whenever the source changes.
- **Build a changed copy of a value rather than changing it in place.** [Types and schemas](types-and-schemas.md#readonly-by-default) says how each type is kept readonly and how to build the copy. It also says which values may change in place:
  - a mutable working value in a variable declared inside a function;
  - a type that must stay mutable, such as a library's type, a global cache or a list a recursive walk fills in place. Disable the rule on that line, with a reason.
- **Write functions over plain data, not classes.** Keep state in a function's parameters, or in a factory that closes over it and returns an object of functions. An `Error` subclass may be a class. Any other class needs the owner's approval. Use `this` only inside those classes. `npm run lint` enforces this through the local oxlint plugin [`scripts/lint/functional.ts`](../../scripts/lint/functional.ts).
- **Keep the room's data, which is persisted and shared between peers, in the shell's storage and sync code,** under `src/sync/`. Hand the core plain, immutable snapshots of it. The receipt's data is essential; only how it's stored and synced belongs to the shell. A service's cache stays beside its service. UI state, such as whether a dialog is open, stays in the component or hook that uses it.
- **Keep no mutable state at module level outside `src/sync/`, unless every caller is meant to share it.** That covers a module-level `let`, and a module-level `const` holding a `Map`, `Set`, array or object that a function changes. Every caller shares it, so a call's result depends on calls it can't see.
  - **Test it by asking whether one call could see what another call left behind.**
  - **Say so in a comment beside state that every caller is meant to share,** such as a connection pool every request reuses.
  - **On the server, keep a request's data in arguments, or in React's `cache` in a Server Component.** Every request and every user shares a server module's state.

## 3. Least power: use the least powerful construct that does the job

This borrows the W3C's rule of least power, which is about choosing among languages: within one language too, the less a construct can do, the more a reader and a tool can tell about what it does.

- **Reach for the weakest form that works:** a value or plain data, then a pure function, then a `switch` or a chain of conditions, then a function or an interface passed in. A handler looked up by a key at run time, `Proxy`, `eval` and calls through computed property names come last, only when nothing weaker works.
- **Handle a closed set of cases with an exhaustive `switch`** over its discriminated union, as _honest types_ writes it, ending in a `never` check, so the compiler names every `switch` a new case has to reach. `npm run lint` reports a `switch` over a union that leaves a case out, and doesn't count a `default` as handling it.
- **Don't turn a `switch` or a chain of conditions into a lookup table to shorten it or to pass a CRAP limit,** whether it's a `Map`, an object or a `Set` read at run time, and whether or not it's called a registry. It hides the branches from a reader without removing them. A table of plain values read for its value, such as region codes to currencies, is data, and a `switch` that only picks such a value may become one. A membership test, such as a `Set`'s `has`, is a branch: one, however many entries the table holds.
- **Use a registry rarely,** a table of handlers looked up by a key at run time. It's among the most dynamic constructs here, so the problem has to need it: cases added at run time by code the module can't know about, which an interface passed in can't serve. Say in a comment beside it why nothing weaker works.
- **Prefer declarative config and plain data to code that builds the same thing at run time,** but never in place of branches, except a `switch` that only picks a plain value, as the rule above says.
- **Never write to a global or to a built-in's prototype,** such as a property of `globalThis` or a method on `Array.prototype`. A polyfill and an entry point a tool runs, such as a test setup file, are the exceptions. A framework guide in this folder may name another.
  - **Test it by asking whether the write changes code that never imported the writer.** Every module shares a global, so a write there reaches all of them.
- **In a module that other modules import, keep import-time side effects to the polyfill entry, [`instrumentation-client.ts`](../../instrumentation-client.ts), and its polyfills.** Importing any other such module only defines its exports: it writes nothing outside the module, and starts no listener, timer or request.
  - **An entry point a tool runs is exempt,** such as a config file, a test setup file or a script's command line. Running it is its job, and no module imports it.
  - **Test it by asking whether deleting an import that nothing uses would change what the app does.** If it would, importing does more than define exports, and no import statement shows it.

```ts
// Wrong: the table hides which handler runs, and the branches it stands for.
const handlers = { add: addItem, remove: removeItem };
function reduce(state: State, action: Action): State {
  return handlers[action.kind](state, action);
}

// Right: every branch is written out, and the compiler checks there's one for each case.
function reduce(state: State, action: Action): State {
  switch (action.kind) {
    case 'add':
      return addItem(state, action);
    case 'remove':
      return removeItem(state, action);
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
}
```

## 4. Earned complexity: pay for complexity only when a use needs it

An abstraction is a bet on how its uses will change. When a use stops fitting, putting the duplication back costs less than bending the abstraction to fit.

- **Add a layer, folder, option, parameter or [seam that swaps a whole collaborator](#when-two-principles-pull-apart) when a current use needs it:** a second caller that needs the same behaviour, not only similar code, or a test that can't run without it. Don't add one for a use you expect; refactoring code for a current use isn't one. One implementation behind a seam is a guess at one; two make it real, and a fake a test needs counts as one.
- **Keep code beside its one user,** until a second user needs it. [Code layout](code-layout.md) says where that is, and when the code moves. Two similar pieces of code are cheaper than the wrong shared one.
- **Share code between two places only when it holds the same knowledge.** Test it by asking whether both copies would change for the same reason, at the same time. If not, keep both, however alike they read.
- **Count repetition the compiler checks toward keeping both copies, not toward merging them.** When the compiler checks two copies against each other, such as a parent's props and its child's, they can't drift apart unnoticed.
- **Don't build a module's interface from that of a child it renders, or what a hook it calls declares for what it receives.** A helper in the same file is part of the code, not a receiver. Its types are the module's own, but may not be built from what another file's child or hook declares for what it receives.
  - **Apply it below a composition root.**
  - **Don't apply it inside [one of our own layers](composition-roots.md#our-own-layers-and-libraries):** `src/sync/`, `src/services/` or `app/api/_<name>/`. There, [_core and shell_](#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it)'s same-layer types stand. An adapter may pass them to its library, or derive types from that library.
  - **Count a deep module's internal layers once a current use needs them,** as this principle's first bullet says. Each then exempts only code inside that deep module, the way one of our own layers does. An internal layer never exempts UI code.
  - **A root may type what it passes by the types its receivers declare,** since fitting implementations to them is its job.
  - **So may the module that renders the real components into a container's slots for its root,** as [React](react.md#containers) says. Only a route, page, layout, `*.root.tsx` or story imports it.
  - **Tests, stories and test helpers, such as a `.testing` fake, count as roots for this rule.**
  - **Pass a child in rather than a dependency through.** When a component passes a store, service or collaborator on to a child, take the child in instead, even if it also calls the dependency. Take it as an element or `children`, as [React](react.md#code-design-principles) says, or through `slots` if it's a container.
  - **If it must carry the dependency, declare its type in its own terms,** not by an interface another module of ours declares. That holds whether it passes the dependency to a child, a hook or a function in another file. The compiler checks the fit.
  - **Banned, outside an is-a wrapper:**
    - **a receiver's own interface:** anything a child it renders or a hook it calls declares for what it receives, in any form. That covers a `Pick`, `&`, `Omit`, `ComponentProps`, an indexed member, and its exported name. "Don't build a module's interface" above says how a same-file helper counts. A type written out in the code's own words is its own, even when it matches the child's exactly;
    - **a dependency's interface the code passes on:** an interface another module of ours declares for a store, service or collaborator, in any form. It's banned when the code passes that dependency to a module in another file: a child, a hook or a plain function. That holds even if it also calls the dependency. Passing a member that is itself a dependency, such as `store.cancel`, counts as passing it. "Don't build a module's interface" above says how a same-file helper counts.
  - **Allowed: every other kind,** such as:
    - **values:** domain types, plain data, and immutable value objects such as a Temporal value or a read-only URL;
    - **the platform and library vocabulary _core and shell_ lets code use as its own terms;**
    - **anything the code declares itself.**
  - **A value or vocabulary type stays allowed when a child or hook uses it too.** It's banned once that child or hook declares it for what it receives.
  - **For a store, service or collaborator the code only calls, _core and shell_ says which types it may use.**
  - **An is-a wrapper may extend or `Omit` from the props of the one element it forwards its remaining props to,** host or component. It may render small parts that belong to that element, such as its label or its error message.
  - **Test for a wrapper by asking whether it forwards its remaining props to one element, and is that element, with extras.**
  - **A component that composes the child among unrelated content isn't a wrapper, and declares its own props.** A card that forwards a map's props and adds a title isn't the map's wrapper.
  - **The examples below illustrate the kinds; they don't list them.**
- **For a function or hook of ours in another file, use the named value types it declares that neither kind banned above covers.** So what a hook the code calls declares for what it receives stays banned. A function's named value types are shared vocabulary, not its private interface.
  - **Apply it where the bullet above applies.**
  - **Apply it to the props, parameters and returns of what the code exports.** A local variable's type inside a body is the code's own.
  - **A same-file helper isn't exported, so this rule doesn't reach it.**
  - **A type derived from a library's function falls outside this rule;** [_core and shell_](#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) and [Composition roots](composition-roots.md#our-own-layers-and-libraries) say whether it's allowed. A library's vocabulary type, such as a schema's inferred type, is allowed. A type that implements an effect, store or service the code receives isn't allowed, except in that effect's own adapter.
  - **Count a component of ours in another file that the code doesn't render as a function here.** Use its named props type, as for any function's named type. `ComponentProps<typeof X>`, `Parameters<typeof X>` and an indexed member of its props type are derived forms.
  - **Derive a type from a function's or hook's signature only in a wrapper that forwards to it.** That covers `Parameters`, `ReturnType` and an indexed member of either.
  - **An alias the code declares doesn't make a derived form its own.**
  - **When a function or hook names no type, declare your own, or give it a named type.**
- **Default each option to what most callers want,** so a caller that doesn't need it passes nothing.

```ts
// Wrong: a mode merges two rules that only read alike. Walking times and flight times change for different reasons.
function roundMinutes(minutes: number, mode: 'walk' | 'flight'): number;

// Right: each rule keeps its own function.
function roundWalkMinutes(minutes: number): number;
function roundFlightMinutes(minutes: number): number;

// Wrong: the title is the trip's, not the map's, so the card isn't the map with extras. It builds its props from the map's.
type TripCardProps = Pick<TripMapProps, 'route' | 'zoom'>;
type TripCardProps = TripMapProps & { readonly title: string };
type TripCardProps = Pick<ComponentProps<typeof TripMap>, 'route' | 'zoom'>;
type TripCardProps = { readonly route: TripMapProps['route']; readonly zoom: number };

// Right: the card names what it takes, in domain types, and the compiler checks it against the map it renders.
import type { Route } from '@/domain/trip/route';
type TripCardProps = { readonly title: string; readonly route: Route; readonly zoom: number };

// Right: the button renders one Button and forwards the rest of its props to it.
type PrimaryButtonProps = ButtonProps & { readonly icon: IconName };

// Wrong: a panel below the root types the store it passes on by its child's types.
type BookingPanelProps = { readonly store: Parameters<typeof BookingList>[0]['store'] };
type BookingPanelProps = { readonly store: BookingListStore };

// Wrong: a local alias for a helper component in the same file, built from the child's props.
type ListStore = Parameters<typeof BookingList>[0]['store'];

// Right: the panel takes the list as an element, so it never carries the store.
type BookingPanelProps = { readonly list: ReactNode };

// Right, when it must carry the store: it declares the type in its own terms.
type BookingPanelProps = { readonly store: { readonly cancel: (id: BookingId) => void } };

// Wrong: the panel passes the store to a function in another file, typed by that module's interface.
import type { CancelStore } from './cancelBookings';
type BookingPanelProps = { readonly store: CancelStore };

// Wrong: a badge derives its value's type from the function it calls.
type FeeBadgeProps = { readonly code: Parameters<typeof formatFee>[0] };

// Wrong: an alias the module declares doesn't make the derived type its own.
export type Code = Parameters<typeof formatFee>[0];
type FeeBadgeProps = { readonly code: Code };

// Right: it uses the type the function names.
import type { FeeCode } from '@/domain/fees/fee';
type FeeBadgeProps = { readonly code: FeeCode };

// Wrong: a legend the page shows beside the map indexes the map's props, though it doesn't render the map.
type TripLegendProps = { readonly zoom: TripMapProps['zoom'] };

// Right: the legend names its own type for the zoom.
type TripLegendProps = { readonly zoom: number };
```

## 5. Deep modules: give each module a small interface over a lot of behaviour

A module earns its place by carrying complexity its callers would otherwise carry. A deep module is one whose small interface hides much more logic than the interface shows. It might be a program with a command line, or a simplified abstraction over complex code that callers use through a few functions.

- **Test a module by imagining it deleted.** If its complexity would reappear in each caller, it's earning its place. If the complexity would vanish with it, it's a pass-through: remove it, so callers use what it wraps. A shell module that only performs effects belongs to _core and shell_, and stays.
- **Gather what changes for the same reason, and separate what changes for different reasons** (single responsibility). A reason is whoever asks for the change, such as whoever sets the receipt's rules, runs the sync, or designs the screens. If two of them would each ask for changes to one module, split it along that line. This is about modules, not about a function doing one thing.
- **Its interface is everything a caller relies on:** its exports and types, and also the invariants it keeps and the errors it can raise. Test it through that interface. A test of the module that has to reach past its interface means the module has the wrong shape. A module inside it is tested through its own interface, which isn't reaching past.
- **Anything that implements an interface keeps the contract its callers rely on,** not only its types: the invariants and errors the interface promises (Liskov substitution). A fake in a test keeps the part the code under test relies on.
- **Put a stable interface where variation is real,** and pass the implementation in (open-closed, read as protected variation, narrowed to variation that's there). Variation is real when there are two or more implementations, a test's fake among them. Move a closed set from _least power_'s `switch` to an interface when the same `switch` over the same union recurs in two or more modules, or when a second implementation of those cases lives outside the module. A payment gateway can show both sides: its callers each declare the interface it fits, which tests fake. Inside its one module, a `switch` on one closed choice picks the card processor.
- **Word an error code raises as [Error handling](error-handling.md#what-its-message-says) says.** It says what went wrong, naming each value in quotes, and what to do only where a person, an agent or the screen acts on the error. An agent or a log reads it.
- **Word a message a person sees on screen as [Wording](../user-experience/wording.md#messages) says.**

## 6. Honest types: let the types rule out states that can't happen

A value that can't be invalid needs no check where it's used.

- **Write alternatives as a discriminated union,** with a discriminator field, such as `status` or `kind`, that names which case a value is. Don't use booleans and optional fields that could contradict each other. Use a union for a value's state or kind even when there are two cases, so a third needs no change of shape. A boolean is fine for a plain yes-or-no fact.
- **Don't make a caller choose what a function does by passing a literal `true` or `false`** (a flag argument). Write two functions, or take a member of a union whose name says which. A boolean passed through from data, such as a checkbox's value, is fine.
- **Parse input where it enters the program,** into a type that guarantees it's valid. Pass that type on, rather than checking the raw value again where it's used. [Types and schemas](types-and-schemas.md#values-with-rules) says how, with a codec for each value whose validity is a business rule.

```ts
// Wrong: nothing stops `loading` and `error` from both being set.
type Rate = { readonly loading: boolean; readonly error?: string; readonly value?: number };

// Right: each state carries only what's true in it.
type Rate =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: string }
  | { readonly status: 'ready'; readonly value: number };
```

## When two principles pull apart

- **Core and shell wins over earned complexity for a business rule,** which goes in `src/domain/` even with one user, as [Code layout](code-layout.md) says.
- **Earned complexity's "default each option" doesn't apply to a configuration value, service or collaborator passed in.** [Composition roots](composition-roots.md#what-a-root-passes-down) says why.
- **Least power and deep modules split a set of cases by where it varies.** A closed set handled in one module is a union with a `switch`. When the same `switch` recurs across modules, or a second implementation of those cases lives outside the module, it's an interface. A registry comes after both, as _least power_ says.
- **For a collaboration test, earned complexity gives way to core and shell's inversion of each collaborator.** It's a parameter even while it's passed in real, before it has tests of its own. The collaboration test earns the parameters as a set, and one composition root wires them all, as [When a collaboration test earns its cost](testing/collaboration-testing-conventions.md#when-a-collaboration-test-earns-its-cost) says.
- **A store's or service's parameter is a seam that earned complexity doesn't count.** Passing one in, as [Composition roots](composition-roots.md#services-deps) says, needs no justification.
  - **The interface the code declares for it is a type the code owns.** Neither earned complexity nor deep modules counts that type as a seam, even with one implementation.
- **When code below a root passes a store, service or collaborator to a module in another file, earned complexity's ban wins.** It wins over core and shell's same-layer types. [_Earned complexity_](#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) says where the ban applies.
- **Of seams, earned complexity counts only one that swaps a whole collaborator.** A container's slots for a [collaboration test](testing/collaboration-testing-conventions.md#collaboration-and-contract-tests) are one. So is a pure function inverted within a layer.
  - **Add one only when _earned complexity_'s test is met.** For a collaboration test, that's when all three hold:
    - the code's job is wiring;
    - most of its collaborators have tests of their own;
    - a test through them would repeat what those tests check.

    Even then, test through the real collaborators when every one is simple. [When a collaboration test earns its cost](testing/collaboration-testing-conventions.md#when-a-collaboration-test-earns-its-cost) owns the test.

## Changing this document

Where each principle comes from, the sources behind it, and why the document is written the way it is are in [code-design-principles.meta.md](code-design-principles.meta.md). Read it only when changing or questioning a principle here.
