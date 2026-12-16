# React: reasons

The reasons for [React](react.md)'s rules.

## Layout: where the rules came from

- **The container lays out its slots, and a slot's component owns only what's inside its border,** as the owner asked on #169 ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7221567617)): "I want RoomView to be responsible for the layout (not their styling) of it's constituent slots and the real components that fill the slots should have zero responsiblitie of their own layout (margin padding display ect) aroudn their root element", then "RoomViewRoot [then the container's name] owns layout not RoomView", and "padding should be the responsitibity of the component iteself and should be considere'd internal layout since it's inside the border and boxshadow".
  - **The component owns its root's whole `display`,** as the owner chose on #169 ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7223464456)), after research. The owner's first message had listed display among what a component mustn't own around its root.
  - **Padding with no border around it is spacing outside the component,** so a component with no border leaves it to its caller's spacing. On #169, merged 2026-11-28, the banner, which has none, lost its padding.
  - **`mergeClasses` wraps `tailwind-merge`,** which the owner approved on #169, merged 2026-11-28, and updated to 3.7.1 for [#172](https://github.com/DetweilerRyan/split/issues/172) on 2026-12-09, so a caller's utility wins over a component's own one it conflicts with. It's behind one helper so it can be swapped, as the owner said: "since it's behind a mergeClasses facad we'll be able to change it out without having to update a lot of code".
- **A document of its own,** first `component-layout.md`, as the owner chose on #169 ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7223464456)), since layout is about how components are written, not how they're tested. It was first part of component and hook testing's container rule.

## Layout: why the component owns its root's whole `display`

- **CSS splits `display` in two.** The outer type "dictates how the principal box itself participates in flow layout", and the inner type sets "how its descendant boxes are laid out" ([CSS Display Module Level 3](https://www.w3.org/TR/css-display-3/), checked 2026-11-27). `flex` is `block flex`.
- **`none` is neither,** since "Elements with either of these values do not have inner or outer display types". So hiding is a separate question from layout, which is why it's the caller's.
- **The outer type rarely matters here:** a flex or grid container blockifies its children's `display` ([CSS Flexbox Level 1](https://www.w3.org/TR/css-flexbox-1/), checked 2026-11-27).
  - **(evidence)** checked in #169's code, merged 2026-11-28: the room's slots sat in grid and flex parents.
- **Tailwind can't split it.** Its display utilities are single keywords, such as `flex` and `inline-flex` ([Tailwind's display docs](https://tailwindcss.com/docs/display), checked 2026-11-27), and no issue or discussion in its repository proposes outer-only utilities. `tailwind-merge` 2.6.1 put every display value in one group, checked 2026-11-27, so a caller's `block` would replace a component's `flex` entirely.
- **Sources hand spacing, not `display`, to the parent:**
  - Max Stoiber: "A component should not affect anything outside it's own visual boundaries" ([Margin considered harmful](https://mxstbr.com/thoughts/margin), 2020).
  - SEEK's Braid: "components should not provide surrounding white space", and things are hidden "by wrapping them with the Hidden component" ([Layout](https://seek-oss.github.io/braid-design-system/foundations/layout)).
  - Every Layout says a flex or grid element "changes the way its child elements behave" ([Boxes](https://every-layout.dev/rudiments/boxes/)).
- **Component libraries put `display` on the root:** shadcn/ui's Card root is `cn("flex flex-col gap-6 … py-6 …", className)`, and Radix Themes sets `display` as a default a caller may override.
- **The counter-position:** Brad Frost's layout context overrides a component's `display` ([Layout & Grid in Design Systems](https://bradfrost.com/blog/post/layout-grid-in-design-systems/), 2022). The rule keeps that only as hiding, or as a variant the component offers.

## Containers

- **Moved here from component and hook testing,** with React's specifics from collaboration testing conventions, as the owner asked on #169 ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7224537910)): "i am interested in the collaboration-tsting-conventions doc staying general and avoiding coupling itself to react components or hooks while react.md can reference collaboration-testing-conventions.md and provide specifics". Component and hook testing keeps how a container is tested.
- **Hooks are called directly** for React's rules of hooks, quoted in [component and hook testing's sidecar](testing/component-and-hook-testing.meta.md).
- **A container is `<Name>.tsx`, and its composition root `<Name>.root.tsx`,** as the owner chose on #169. In review the owner first proposed the container as `<component>.root.tsx` ([comment](https://github.com/DetweilerRyan/split/pull/169#discussion_r4721563160)), and invited push-back; the session pointed out that "root" already means the composition root in these documents. The owner then asked for it the other way round, and chose it ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7224190409)).
  - **`.root` reads like the other file infixes** (`.test`, `.meta`, `.browser`): the composition root is about its container, wiring it and holding no logic.
  - **The names reversed what the owner chose earlier,** when, in #169's review before 2026-11-28, the composition root was `RoomView` and the container `RoomViewRoot`, so that "root" means one thing.
  - **A nested container has no root file,** since its parent's root binds it.
- **The module that renders a container's real components for its root is `<Name>.slots.tsx`,** from #370, on 2026-12-12. The session proposed the name, and the owner accepted it, with `RoomView.slots.tsx`, on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441). The check of [Composition roots](composition-roots.md#the-strict-import-rule)' strict rule exempts it, and knows exempt files only by name, as its [sidecar](composition-roots.meta.md#the-strict-import-rule) says. `roomSlots.tsx` became `RoomView.slots.tsx`.
  - **`.slots` reads like `.root`:** it names what the file is to its container.
  - **Not taken: `*Slots.tsx`,** which would also exempt a component named for its own slots, such as a booking form's `TimeSlots.tsx`. **Not taken: `.root.tsx`,** which would also let it name globals, which React's rule says it doesn't.
- **Slots, not parts,** as the owner asked in review: "we should probably use the term slots instead of parts to be more inline with the broader react community" ([comment](https://github.com/DetweilerRyan/split/pull/159#discussion_r4711932004)). MUI names the prop that takes the components a caller passes in `slots`, and React's docs liken elements passed as props, such as `left={<Contacts />}`, to "slots" in other libraries ([Composition vs Inheritance](https://legacy.reactjs.org/docs/composition-vs-inheritance.html)). `RoomView`'s prop was renamed in #165, closed 2026-11-28.
- **A container declares its store's and services' interfaces in its own terms.** It imports nothing that implements them from our own layers or an I/O library. The owner decided this on [#369](https://github.com/DetweilerRyan/split/issues/369#issuecomment-7626793582) and #372 on 2026-12-11, to match #159's "true dependency inversion". Until 2026-12-11, the rule said only that the container declares them. Until 2026-12-11, `ReceiptEditor` typed its store as a `Pick` of the sync layer's store, and `RoomItems` indexed one of its members. Until 2026-12-11, `RoomView` declared `RoomStore` itself, but imported the `SavedIdentity` type. The "wrong" example is made up, as the principle's is. The reasons, sources and how the scope changed on #372 are in [code design principles' sidecar](code-design-principles.meta.md#dependency-inversion-below-a-root-369).

### React's own reasons, moved from collaboration testing conventions' sidecar

- **Precedent in React is partial:** react-select types its `Option` slot as a component of `OptionProps`, the props it passes ([react-select components](testing/testing-conventions.meta.md#react-select-components)), but imports that type from the real `Option`'s module and defaults to the real components. It's precedent for typing a slot by what's passed to it, not for no defaults; no React library the research found has a slot with no default.
- **A prop, not context:** React's docs say to start by passing props, which make "the data flow explicit", before context ([Passing Data Deeply with Context](testing/testing-conventions.meta.md#react-context)), and Kent C. Dodds says "Don't reach for context too soon!" ([Application State Management with React](testing/testing-conventions.meta.md#kcd-state-management)). React Redux removed the `store` prop in v6 and brought it back in v7 because "Some users expressed concerns that working with context in unit tests was not sufficient" ([v7.0.1](testing/testing-conventions.meta.md#react-redux-701)).
- **Context is the other way to inject a store,** sharing "the store instance via React Context - not the store values themselves" ([Zustand and React Context](testing/testing-conventions.meta.md#tkdodo-zustand-context)), advice for app code with a deep tree. A container one level below its composition root can take a prop, as React's docs advise first.
- **A mutable store prop fits React's rules:** they say "A component's props and state are immutable snapshots. Never mutate them directly" ([Components and Hooks must be pure](testing/testing-conventions.meta.md#react-pure)). A store prop's identity stays the same, its methods run outside render, in event handlers and effects, and render reads it only through `useSyncExternalStore`, React's hook for subscribing to an external store, which says "If the underlying store has mutable data, return a new immutable snapshot" ([useSyncExternalStore](testing/testing-conventions.meta.md#react-use-sync-external-store)), as `useReceiptStore` did on 2026-12-11.
- **Why slots and not hooks:** React's docs sanction components passed as props and children, like slots in other libraries ([Composition vs Inheritance](testing/testing-conventions.meta.md#react-composition)), and forbid passing hooks as values, naming dependency injection through a hook prop as the thing not to do ([React calls Components and Hooks](testing/testing-conventions.meta.md#react-rules-hooks)). So a container's slots are collaborators, and its hooks aren't.
- **The least powerful seam:** _least power_ ranks plain data before an interface passed in. React elements are plain objects that can be passed as props, which React likens to slots ([Composition vs Inheritance](testing/testing-conventions.meta.md#react-composition)), so an element slot is a seam the code only places, never calls, with no interface beyond `ReactNode`; a render function is an interface passed in.

## Code design principles

- **Asked for by the owner on #169** ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7224950578)): "make sure the new components doc mentions specifics of how each code design principle is applied".
- **Each bullet applies a principle, and links to it rather than restating it,** so the principle stays the one source of its reason.
- **The applications are React's usual ones:** deriving state during render, and not mirroring props into state, are what React's docs advise in [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) and [Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure).

## A component formats a parsed value, and never parses one while it renders

- **Asked for by the owner** on [#183](https://github.com/DetweilerRyan/split/issues/183#the-rule), after noticing, on 2026-11-30, that `RestaurantModal` parsed the purchase date at render. `AppBar` parsed the same value again, by its own call. That day, the dialog turned the website and phone into `URL`s at render. #183's second pull request, merged 2026-12-01, moved those parses into the store, where the values enter.
- **Reason:** a value parsed at render is parsed again on every render, by every component that shows it. Each can drift to its own rule. Parsed once where it enters, it reaches every component with one type and one rule, as _honest types_ asks.
- **Formatting stays in the component,** since how a date or an amount reads on screen is the UI's decision, not a business rule.
- **The ban is on parsing while it renders, not in a handler.** The owner's decision of 2026-11-30, [recorded on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530), bans parse calls only in a component's or hook's top level. A form's handler parses what the user types, as the rule before this one asks. The first wording, "never parses one", read as banning that too. An independent review of #183's first pull request found the conflict.
- **`render/no-parse` checked the rule from #183's second pull request, merged 2026-12-01,** as the owner decided ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)). [Its sidecar](../../scripts/lint/render.meta.md) gives the reasons for its scope.
- **A value that doesn't decode shows its text, with a note,** as the owner chose for #183's second pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7317121763)): "Text + hint". On 2026-12-01, `UnreadableNote` followed it, in amber: "Can't read this website", or whatever it should have been. That day, the app bar showed the text alone, to stay compact. Amounts keep their text too, as the owner chose later ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7318696090)).

## Review against this document

- **Asked for by the owner on #169** ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7225318267)), after a review of the room's code against this document: "go with your recommendation".
- **A `className` only when a caller places the component:** the rule first read as applying to every component, so on #169, merged 2026-11-28, every slot component of the room took one, and only the app bar was given one. Earned complexity asks for a prop a current caller needs.

## Second review

Found in independent reviews of #169 and of #181, and applied as the owner decided on #181 ([recorded](https://github.com/DetweilerRyan/split/pull/181#issuecomment-7284535000)).

- **A component that reads most of the snapshot takes all of it,** such as one that computes the receipt's totals. Listing most of the snapshot's fields as props would cost more than it saves. It renders again whenever the snapshot changes, which the totals need anyway. A component that reads a few fields, such as the restaurant dialog's six on #181 (2026-11-30), takes them as separate props.
- **An element for content a component only places is plain composition,** not a seam a collaboration test must earn. React's docs sanction passing JSX as children and as props ([Passing JSX as children](https://react.dev/learn/passing-props-to-a-component#passing-jsx-as-children)), and the component never calls into it. On #181, merged 2026-11-30, the room's items took the editor this way.

## Research into the review's open questions

The owner asked for web research on seven questions the review left open, and chose on #169 ([recorded](https://github.com/DetweilerRyan/split/pull/169#issuecomment-7225941414)).

- **One page column, used by the page and inside a full-width bar.** GOV.UK puts its `govuk-width-container` inside its full-width header and around `<main>` ([Layout](https://design-system.service.gov.uk/styles/layout/)). MUI's and Radix's `Container`, Braid's `PageBlock` and Bootstrap's navbar container do the same.
  - **A class, not a component,** as _least power_ asks: it only sets classes, as `.card` does.
  - **Not taken:** the page passing its column into the bar, which GOV.UK offers only as an override (`containerClasses`); and full-bleed grids or subgrid, which need the bar inside the page's grid.
- **Separate props, not a `Pick`.** React's docs allow either for style ([Passing Props](https://react.dev/learn/passing-props-to-a-component)), but for rendering they advise "the minimum necessary information in its props. For example, it could accept individual values instead of a whole object" ([memo](https://react.dev/reference/react/memo)). Redux's style guide says the same of selectors.
- **A constant for a value that's the same in every deploy, superseded on 2026-12-11.** The owner's [configuration decision](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630041482) replaced it: such a value is configuration, which [Composition roots](composition-roots.md#configuration-config) passes down. The twelve-factor app had been its source: such config "does not vary between deploys, and so is best done in the code" ([Config](https://12factor.net/config)). Testing Library tests time with fake timers ([Using Fake Timers](https://testing-library.com/docs/using-fake-timers/)). Seemann's reasoning moved to [Composition roots' sidecar](composition-roots.meta.md).
- **`| undefined` on every optional property** moved to [Types and schemas](types-and-schemas.md#optional-properties), with its reasons in [its sidecar](types-and-schemas.meta.md#optional-properties).
- **Dialogs, an `open` prop or conditional rendering,** went to research of their own on [#177](https://github.com/DetweilerRyan/split/issues/177), which [A dialog is rendered only while it's open or leaving](#a-dialog-is-rendered-only-while-its-open-or-leaving) settles.
- **Simple collaborators** are defined in [collaboration testing conventions' sidecar](testing/collaboration-testing-conventions.meta.md#when-a-collaboration-test-earns-its-cost).

## Money and rates in a text field

This section describes the field on 2026-12-01, when #183's third pull request, #217, merged.

- **Chosen by the owner** for #183's third pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840)): "Do it in PR 3".
- **Why not `<input type="number">`:** browsers handle a decimal comma inconsistently there. iOS 26.2 and later, in German, types a point for a comma ([Apple forums](https://developer.apple.com/forums/thread/818268), checked 2026-12-01). GOV.UK [moved away from it](https://technology.blog.gov.uk/2020/02/24/why-the-gov-uk-design-system-team-changed-the-input-type-for-numbers/), and HMRC's [currency input pattern](https://design.tax.service.gov.uk/hmrc-design-patterns/currency-input/) uses a text input.
- **A comma reads as the decimal point** in what's typed, but not in a stored value, whose codec still reads a number. Thousands separators aren't read, since `1.234` could be either.
- **It writes when the person leaves the field,** since a text field that redrew from the stored number on each keystroke would drop a half-typed `12,`. Totals update then, rather than on each keystroke.
- **It also writes on Enter, and when the page is hidden,** as the owner decided on #217 ([decision](https://github.com/DetweilerRyan/split/pull/217#issuecomment-7322181232)). Closing the tab or switching apps on a phone may not blur the field, so what was typed could be lost. Projects that hit this saved on `visibilitychange` and `pagehide` ([ushabti #79](https://github.com/jaklimoff/ushabti/pull/79), [Chrome's Page Lifecycle docs](https://developer.chrome.com/docs/web-platform/page-lifecycle-api)).
- **Leaving a field without changing it writes nothing,** so passing through can't replace a value a peer stored, or re-date a rate. An independent review of #183's third pull request found that it did.
- **A rate typed by hand is dated with the person's local day,** as the owner chose ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840)). Until #183's third pull request, merged 2026-12-01, the app used the UTC day, first through `Date`'s `toISOString()`, then through `Temporal`. The two days differ whenever local time and UTC fall on different dates.
- **Text that isn't a number writes nothing,** and the field keeps it and says so. Writing 0 would replace what the person meant.

## A dialog is rendered only while it's open or leaving

- **The owner chose that a dialog's state resets when it closes,** on #177 ([recorded](https://github.com/DetweilerRyan/split/issues/177#issuecomment-7287420524)), after the research there ([comment](https://github.com/DetweilerRyan/split/issues/177#issuecomment-7226027694)).
- **React keeps state while a component is rendered.** Its docs say "React preserves a component's state for as long as it's being rendered at its position in the UI tree" ([Preserving and Resetting State](https://react.dev/learn/preserving-and-resetting-state)).
- **The libraries agree.** Radix, Headless UI, MUI and React Aria unmount a dialog's content while it's closed. Users report state that outlives closing as a bug ([MUI #16325](https://github.com/mui/material-ui/issues/16325)).
- **No `open` prop, superseded on 2026-12-14.** On 2026-11-30 a dialog that was rendered was open, as the room's modal dialog already was, so a caller couldn't render a closed one. The owner's [decision on #393](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7683295000) replaced it: **"A: open + onGone, update rule"**. A dialog that animates out takes `open` and `onGone`, and the caller stops rendering it in `onGone`.
  - **#177's goal still holds:** the dialog unmounts once it's gone, so its state resets when it closes. "No `open` prop" was a shortcut to that, from before any dialog had exit motion.
  - **Why it changed:** #393's sheet slides away, and the room had to tell a sheet that's leaving from one that's up, to show its own toast while it leaves, to bring the sheet back up from where it is when its opener is tapped again, and to keep two sheets off screen.
  - **The libraries do the same,** read 2026-12-14: Headless UI's `Transition` takes `show` and calls `afterLeave` ([Transition](https://headlessui.com/react/transition)); React Transition Group's `Transition` takes `in` and calls `onExited` ([Transition](https://reactcommunity.org/react-transition-group/transition)); React Aria's modal exposes `isExiting` while it animates out ([Modal](https://react-aria.adobe.com/Modal)). Radix keeps a closing element mounted through its `Presence`, which watches the element's animation ([presence.tsx](https://github.com/radix-ui/primitives/blob/main/packages/react/presence/src/presence.tsx)), and Motion's `AnimatePresence` keeps a removed child until its exit animation ends ([AnimatePresence](https://motion.dev/docs/react-animate-presence)).
  - **Not taken, from the same research:**
    - **a hand-rolled presence wrapper,** as Radix's and Motion's are, which would keep "no `open` prop" but hold the last props of a removed child, so they go stale, in a fiddly module of its own;
    - **React's `<ViewTransition exit>`** ([ViewTransition](https://react.dev/reference/react/ViewTransition); [Next's view transitions guide](https://nextjs.org/docs/app/guides/view-transitions)), which animates a snapshot of what left. A snapshot can't be grabbed or reversed, so a tap mid-slide is lost;
    - **an imperative ref handle,** such as `sheet.current.close()`, which hides the same state behind a ref;
    - **a timer that delays the unmount,** which can't follow a scroll whose timing the browser sets. Chrome's guide to animating to and from the top layer times the exit in CSS instead ([Animate to and from the top layer](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/animate-to-from-top-layer)).
- **A caller never mounts one with `open={false}`,** which would open and close it at once.
- **Not taken:** keeping `open` and remounting the dialog with a `key` ([Radix discussion #1518](https://github.com/radix-ui/primitives/discussions/1518)), which hides the reset in each caller.
- **Focus returns to the opener,** as the WAI-ARIA dialog pattern asks ([Dialog (Modal) Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)).
  - **(evidence)** checked in the code on 2026-12-10: closing by a button lost focus unless the dialog called `close()` before React removed it.

## A dialog asks before losing input

- **Asked for by the owner on [#185](https://github.com/DetweilerRyan/split/pull/185)**, after research into the review points: "apply these changes to their prs". Rendering a dialog only while it's open made an accidental tap outside lose a pasted receipt.
- **Design systems agree a dialog holding unsaved input shouldn't close on an outside tap without asking.** Primer: "if the Dialog contains a form that can have unsaved changes, the backdrop won't dismiss the Dialog" ([Dialog guidelines](https://primer.style/product/components/dialog/guidelines)). Apple's HIG asks people to confirm before a sheet with unsaved changes is dismissed ([Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)), unverified: the page wasn't reread.
- **Asking, not refusing to close:** the HTML spec's own example cancels the dialog's `cancel` event when there's unsaved data ([close requests](https://html.spec.whatwg.org/multipage/interaction.html)). `dialog-closedby-polyfill` 1.4.0, the version installed on 2026-12-11, sends a cancellable `cancel` too, so it works where Safari lacks `closedby`.
- **Only input that would take long to enter again.** A name, as in the identity dialog on #185 (2026-11-30), is quick to type again, so asking would only slow the person down.
- **Not taken:** turning off a tap outside for every dialog with a field.

## The document's name

- **First `components.md`, "Components".** It was retitled "Components and hooks" on [#286](https://github.com/DetweilerRyan/split/issues/286) when the hook rule and the browser-API rules moved here, and kept its file name.
- **Renamed `react.md`, "React", on #291,** as the owner decided ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7555665424)): "react.md and full-stack nextjs.md, do it in 291".
  - **The owner's reason:** "the components.md doc name feels a bit too specific and so does nextjs.md" ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7555564044)).
  - **It covers server components too.** The owner noted that "existing or future guidance in components.md may apply to server side components as well". So each section says where it applies.
  - **Hooks and Browser APIs are client only,** since a server component can't call a hook or reach the browser. Next's guide says to use Client Components for "Lifecycle logic", "Browser-only APIs" and "Custom hooks" (`node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`, Next 16.4.5).
  - **A line marked _(client)_** in a shared section needs state, effects or a hook. Examples are `useState`, a dialog that closes, and a field that writes when left.
  - **The boundary with [Next.js](nextjs.md):** this document says how a component or hook is written; that one says where code runs, and how the framework's APIs are used. Browser APIs stays here, and points there for the URL.
- **Not taken:** "front end" as the umbrella for the two documents, which the owner rejected since Next.js is full stack.

## Containers in server and client components

- **Containers stay in the shared Components section,** with their client-only lines marked, as the owner decided on #291 ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7556042221)).
- **A client container may call hooks; a server one only places element slots.** A server component can't call hooks, so it wires only by placing what its caller rendered.
- **Render-function slots are client only.** A function can't cross from a server component to a client one: "Props passed to Client Components need to be serializable" (`node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`, Next 16.4.5). So binding a nested container in a render function is client only too.
- **Providing a context is client only.** The same guide says: "React context is not supported in Server Components".
- **Shared:** element slots, `className` placement, composition roots, and taking the store and services as props.

## Hooks per concern

- **"Hooks per concern":** the owner's answer on [#93](https://github.com/DetweilerRyan/split/issues/93) for splitting `RoomView` into hooks, each a function of its inputs, with `RoomView` composing them and rendering. On 2026-11-24, #108 made them `useIdentity`, `useSeedImport`, `useSharing`, `useExchangeRate`, `useToast` and others.
- **Where they live** is [code layout's](code-layout.meta.md#code-one-route-or-module-uses-lives-beside-it): beside `RoomView` on 2026-11-24, not in `src/hooks/`, where they first went as the reversible default, since #93 didn't name a folder.
- **Inputs are arguments** so that each hook is tested with fakes, as [testing conventions](testing/testing-conventions.md#replacing-external-dependencies) prefer, and so the owner's "each hook and component" are tested on their own.
- **Only outside effects and browser state are arguments.** A pure domain function, such as `createRoomId` or `localeCurrency` on 2026-11-24, runs the same in a test, so a hook calls it directly. On 2026-11-24, a browser global, such as `sessionStorage` or `location`, defaulted to the real one, so callers needn't pass it, as review of #93's pull request found. The browser-API rules of [#286](https://github.com/DetweilerRyan/split/issues/286) dropped that default, as [Browser APIs](#browser-apis) says.
- **Not taken:** components that own their dialog's state, the other option #93 offered.

- **Moved here from code layout on [#286](https://github.com/DetweilerRyan/split/issues/286),** as the owner asked: code layout keeps to where files go, not how code is written. The browser-global default sentence was dropped. Its examples changed too, as the owner decided on #291 ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7542340743)): it had named the clipboard, `sessionStorage` and `location` as arguments, which contradicted the browser-API rules. They became what an adapter gives, and `location` went.

## Browser APIs

- **Asked for by the owner on [#286](https://github.com/DetweilerRyan/split/issues/286),** on 2026-12-09, after flagging `window` reads in review of #283 ([review comment](https://github.com/DetweilerRyan/split/pull/283#discussion_r4851517893)). The owner agreed to the issue's plan: which rule goes in which document, the lint rule, and the migrations.
- **Why `useSyncExternalStore`:** React's docs say of a browser value such as `navigator.onLine`: "This value can change without React's knowledge, so you should read it with `useSyncExternalStore`." Its `getServerSnapshot` "will be used only during server rendering and during hydration of server-rendered content on the client" ([useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore), checked 2026-12-09).
- **Why never during render:** Next's hydration-error page lists among the causes "Using checks like `typeof window !== 'undefined'` in your rendering logic" and "Using browser-only APIs like `window` or `localStorage` in your rendering logic" ([Text content does not match server-rendered HTML](https://nextjs.org/docs/messages/react-hydration-error), checked 2026-12-09). The page isn't among the guides installed with `next`, so it's quoted from the site.
- **Why an adapter:**
  - **A replaced global is replaced for every module that names it,** until the test restores it. An adapter makes the seam one module, which a test mocks, or whose result a composition root passes in.
  - **A default argument that reads a global** hides the global in a signature. Until #291 merged on 2026-12-09, it needed a `typeof window` check, since the default runs wherever the hook does.
  - **Next names the same globals** as what a Client Component may use: "Browser-only APIs. E.g. `localStorage`, `window`, `navigator.geolocation`, etc." (`node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`, Next 16.4.5).
- **Timers and `fetch` need no adapter,** decided in the session on #286, and confirmed by the owner for `fetch` on #291 ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7542340743)). The issue left it open: a timer adapter, or the bare `setTimeout` if the lint rule didn't cover it. #286's rule, merged with #291 on 2026-12-09, didn't.
  - Node and the browser both have them, and Vitest's fake timers replace timers in a test, as the toast's tests did on 2026-12-09.
  - An adapter would only pass the call through, which [_deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) says to remove.
  - The issue's wording listed timers among the APIs an adapter reaches. They're named instead in their own rule, which says they need none.
  - **From #299's second pull request, merged 2026-12-09, the toast took a scheduler,** which the root built from `window` with `createScheduler`, and lint refused fake timers, as [the testing conventions' sidecar](testing/testing-conventions.meta.md) says.
    - **The scheduler refused a delay no timer keeps from 2026-12-09,** with a `RangeError`: anything but a whole number of milliseconds from 0 to 2,147,483,647. The owner decided it on [#299's second pull request](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7562261843).
      - **Browsers keep the delay as a signed 32-bit integer.** MDN says a longer one "will cause an integer overflow", running at once or after a short, wrong delay ([setTimeout, Maximum delay value](https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout#maximum_delay_value), checked 2026-12-09).
      - **Node runs it after 1 ms:** "When `delay` is larger than `2147483647` or less than `1` or `NaN`, the `delay` will be set to `1`" ([Timers](https://nodejs.org/api/timers.html#settimeoutcallback-delay-args), v26, checked 2026-12-09). Node 26.13.1 also prints a `TimeoutOverflowWarning`.
      - **On 2026-12-09, every caller passed a small constant,** so a delay out of range is a programming error, and failing loudly beats firing early. The owner rejected clamping, which silently shortens a delay, and chaining timers, which supports long delays nothing needs.
      - **On 2026-12-09, the toast rounded the time it had left up when it paused,** since `performance.now()` reads fractions. Rounding up never cleared it early. The fake scheduler refused the same delays, so its tests would catch a fraction.
      - **A toast paused as it falls due, before its timer ran, clears as soon as it's resumed,** with a 0 ms timer, since [#309](https://github.com/DetweilerRyan/split/issues/309), closed 2026-12-09. It had 0 ms left, which `resume` had read as nothing to resume, so the toast stayed up until the next one. A 0 ms timer goes through the same path as any other delay, and the delay check accepts it. From then, `left` was `undefined` when there was nothing to resume.
- **`crypto` needs no adapter either,** the owner decided on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7557611084). Node and the browser both have it, so shell code calls it directly. On 2026-12-09, `src/domain/` refused it, as [the code design principles' sidecar](code-design-principles.meta.md#decisions) says.
- **The direct-call list moved to [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it),** the owner decided on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7558019108). Server code calls them too, so Browser APIs pointed to the principle. The owner then removed that line, on [the same pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7559069865), in favour of the composition-root rule of [#299](https://github.com/DetweilerRyan/split/issues/299). Browser APIs now says nothing about which globals need no adapter.
- **The clipboard has an adapter, and the composition root has no exemption,** decided in the session on #286. An override for the root would make it a second file naming a global, and would let it name any of them. On 2026-12-09, the root imported the adapter and passed what it gave to the container, whose tests passed a fake, as before.
  - **The composition-root rule removed the clipboard adapter in #299's second pull request, merged 2026-12-09.** The root then passed `navigator.clipboard` itself, as [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) lets only a root do.
- **The share link's origin is the page's own,** read through `useSyncExternalStore` on #291 (2026-12-09). A preview uses a separate Liveblocks project, so its link must stay on the preview. Vercel's production URL would send it to production, where the room doesn't exist. The server snapshot was none, and the link then blank, as it was outside a browser.
- **On 2026-12-09, the container read the origin and passed it to `useSharing`,** so the hook still took its browser state as an argument, as [Hooks](react.md#hooks) asks. Its test passed plain origins.
  - **The composition-root rule moved the read to the root in #299's second pull request, merged 2026-12-09.** `useSiteOrigin` was gone. `RoomView.root.tsx` passed `location.origin` as a string, and `useSharing` took a string.
  - **(evidence)** checked in the code on 2026-12-09: `RoomView` loaded only in the browser, through `RoomApp`'s `ssr: false`, so it needed no server snapshot.

### The lint rule

- **`no-restricted-globals` in an override for `app/**` and `src/**` on 2026-12-09,** as #286 asked, for `window`, `document`, `navigator`, `location`, `history`, `localStorage` and `sessionStorage`.
  - **It reports a reference to the global variable,** so it catches `window.innerWidth`, `document.title`, a bare `location` or `history`, a call through `window`, and `typeof window`. A parameter or local of the same name isn't the global, so it passes.
  - **It doesn't see `globalThis.window` or `self.location`.** **(evidence)** checked in the code on 2026-12-09: no app code used either. `no-restricted-properties` later covered them, from [#292](https://github.com/DetweilerRyan/split/issues/292), in the same overrides, as [the code design principles' sidecar](code-design-principles.meta.md#globals-292) says.
  - **Each message names this document,** as #286 asked.
- **On 2026-12-09, the adapters' override listed each file,** so a new adapter was a deliberate edit, and a file elsewhere with an adapter's name wasn't exempt. Each path escaped `[room]`'s brackets, which a glob reads as a character class. Review of #291 found that a `*` in their place exempted the same name in any other `app/r/` folder.
- **On 2026-12-09, tests were exempt** where the other test overrides exempted them: `*.test.ts` and `*.test.tsx`. A test can then arrange its case, and an adapter's test can reach the real API. `src/domain/`'s override came later, so its tests kept the domain's bans.
- **`history` joined `src/domain/`'s list on 2026-12-09,** which replaced this one there, so the domain refused every global the rest of the app did.
- **On 2026-12-09, [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) checked it,** with the real oxlint on throwaway files: each global in `app/` and `src/`, each form a read takes, the exemptions, and folders outside the app.

### Hits when the rule was turned on

- **(evidence)** checked in the code on 2026-12-09, at `main`'s 4e3585a after #283, as the rule was turned on: seven places outside tests named a browser global. They read the page's address, device storage and its `storage` event, timers, the page's hiding, a confirm dialog and the clipboard. Two took a global as a default argument, and #286's list had missed one. `git grep` found these in `app/` and `src/`:

| Code                                        | Global                                                         | Became                                                                     |
| :------------------------------------------ | :------------------------------------------------------------- | :------------------------------------------------------------------------- |
| `app/r/[room]/_room-view/useSharing.ts`     | `window.location`, a default argument                          | `useSiteOrigin`, which the container calls and passes in                   |
| `src/sync/savedIdentity.ts`                 | `window.localStorage`, and `window`'s `storage` event          | `src/sync/deviceStorage.ts`                                                |
| `src/sync/liveblocksAuth.ts`                | `window.localStorage` and `window.fetch`, as default arguments | `deviceStorage` for the storage, and `fetch` itself. #286's list missed it |
| `app/r/[room]/_room-view/useToast.ts`       | `window.setTimeout` and `window.clearTimeout`                  | `setTimeout` and `clearTimeout`                                            |
| `app/r/[room]/_room-view/DecimalInput.tsx`  | `document`'s `visibilitychange` and `window`'s `pagehide`      | `pageHide.ts`                                                              |
| `app/r/[room]/_room-view/ModalDialog.tsx`   | `window.confirm`                                               | `confirmDialog.ts`                                                         |
| `app/r/[room]/_room-view/RoomView.root.tsx` | `navigator.clipboard`, at the composition root                 | `clipboard.ts`                                                             |

## Composition roots (#299)

- **Browser APIs, Hooks and Containers were rewritten for [#299](https://github.com/DetweilerRyan/split/issues/299),** which the [code design principles' sidecar](code-design-principles.meta.md#only-a-composition-root-names-a-global-299) records. Only a composition root names a global, so from 2026-12-09 a component or hook no longer imported an adapter.
  - **It reverses two of #286's decisions above:** that a hook or component imports its browser API's adapter, and that the composition root gets no exemption. A root is now the one place a global is named.
  - **The lint rule above gave way to #299's,** which the principles' sidecar describes. The adapters' override was gone by #299's second pull request, merged 2026-12-09.
- **Props or hook arguments by default,** the owner's first decision on #299 ([recorded](https://github.com/DetweilerRyan/split/issues/299#issuecomment-7559790431)).
  - **React's docs advise passing props before reaching for context** ([Passing Data Deeply with Context](testing/testing-conventions.meta.md#react-context)).
  - **The collaboration conventions already pass services this way,** and a test's fake is then plain in its arguments.
  - **The design measured how far each service travelled** from the room's root, on 2026-12-09. All but the page lifecycle travelled at most one component, and that one two or three.
- **A context only when three things hold:**
  - a platform capability, not room state, which stays with the store that [Containers](react.md#containers) passes as a prop;
  - two or more components that don't use it in between;
  - a root that provides it.
- **No working default:** the context's default is `null`, and its hook throws. A no-op default would drop work silently, such as unsaved input when the page hides.
- **One-line adapters are deleted,** the owner's second decision. A factory that only passes the global through is a pass-through, which _deep modules_ removes. So the root passes the global, or the object it belongs to.
  - **An adapter with logic becomes a factory** taking the narrowest object the global belongs to. The root passes the real object, which keeps `this` bound, and a test passes a plain one.
  - **The design's example** is the page lifecycle, which combines `document`'s visibility and `window`'s `pagehide`. The document's example is made up, as [single source of truth](../prose/single-source-of-truth.md#referencing-code) asks.
- **A scheduler in place of fake timers:** the issue's rule included timers, so a hook that schedules work takes one. Fake timers replace the timer globals, which [testing conventions](testing/testing-conventions.md#replacing-external-dependencies) now refuses.
  - **The scheduler returns a cancel function,** in the design, so no type needs `typeof setTimeout`, which the lint rule refused even as a type on 2026-12-11.
- **The locale and time zone come through a context,** since [#300](https://github.com/DetweilerRyan/split/issues/300), the owner's decision in review round 1 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7567804521)).
  - **They meet the three conditions.** They're the browser's settings, a platform capability. They pass through components that don't format, such as `RoomItems` and `ItemRow` on 2026-12-09. The room's root provided them then.
  - **A first version passed them as props,** reasoning that every component they passed through used them. That was wrong.
  - The [code design principles' sidecar](code-design-principles.meta.md#the-default-locale-and-time-zone-300) has the rest.
- **The Containers line about adapters** now calls a browser API the container uses or hands on a service, bound by its root. The context the root provides isn't a service prop.
- **The real components may be rendered in a module only the root and stories import,** which names no global, the owner's decision in review round 1 on #322 ([recorded](https://github.com/DetweilerRyan/split/pull/322#issuecomment-7572546572)). On 2026-12-10, the room's stories rendered the same slots as its root, from `roomSlots.tsx`, without importing the root. The root imported the Liveblocks provider and bound the browser.

## Motion

- **Springs as `linear()` tokens** came with the user-experience principle _continuity_, on [#345](https://github.com/DetweilerRyan/split/pull/345), 2026-12-10. [Layout and motion's sidecar](../user-experience/layout-and-motion.meta.md#animation) has the springs' sources.
- **`linear()`** draws any curve, a spring's included, from points, as Chrome's [article](https://developer.chrome.com/docs/css-ui/css-linear-easing-function) shows, so CSS can play a spring without JavaScript.
- **Stiffness and damping in a comment** keep the generated points checkable, and let a later session regenerate them. **(house choice)**
- **One `@media` block** keeps reduced motion in one place. **(house choice)**
- **A thrown element needs its own spring, not a `linear()` token,** because a token's curve is fixed when it's written, while a throw starts at the finger's velocity, known only on release. Added with the gesture rules on 2026-12-10 ([Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/)). No library, since a small spring is a few lines and [dependencies](../engineering/dependencies.md) need the owner's approval. **(house choice)**
- **`transform` and `opacity`** animate without moving the layout, so they cause no layout shift. **(opinion)**, from the session's knowledge of how browsers render, not a page read. Moved from Layout and motion's sidecar on 2026-12-10.
- **Easing `width` is allowed for a contained move,** because Layout and motion sanctions the move, and `transform` can't grow a box without scaling its contents. **(house choice)**

## What would reopen this

- **Tailwind gains outer-only display utilities,** or a caller keeps needing to change a component's outer type.
- **A browser API that a test can't fake through what its root passes.**
- **A second capability that meets the context rule's three conditions,** which would test the rule.
- **A lint rule comes to guard the other rules,** as [#175](https://github.com/DetweilerRyan/split/issues/175) plans; this document would then point to it.

## Taps

- **One guard decides when a control takes a tap, and a component marks a layer at most.** The owner asked on [#441](https://github.com/DetweilerRyan/split/issues/441) on 2026-12-16: "make sure that what is being built is well abstracted and doesn't leak throughout the code. it should be a deep module" ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781696459)). So the rules here keep later code from timing taps itself. [The guard's sidecar](../../src/components/ui/tapGuard.meta.md) has the design.
- **Wrong:** a toast that holds a `takesTaps` state and a timer, as the spike on [#442](https://github.com/DetweilerRyan/split/issues/442) did. The guard's `notice` marker does the same with no code in the toast.
- **Acting on `click`, and a control's element or role, came from #451's review on 2026-12-16.** It found them the two ways code could bypass the guard: a handler on a press or lift event, which the guard doesn't stop, and a clickable element it doesn't count as a control. **(house choice)**
- **A press style on the control itself, from the same review.** The stylesheet's `active:` override reaches only `:active` on the element carrying `data-tap-held`. **(house choice)**
