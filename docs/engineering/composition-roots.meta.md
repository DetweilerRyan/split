# Composition roots: reasons and sources

Why [Composition roots](composition-roots.md) says what it does. Read it only when changing or questioning a rule there. Why code inverts its dependencies at all, and the retrospective that started this, are in [code design principles' sidecar](code-design-principles.meta.md#dependency-inversion-below-a-root-369).

## A document of its own (#372)

- **Split out of _core and shell_ on 2026-12-11,** as the owner decided on [#372](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631301512) after its eighth review. Principle 1 keeps a short general rule: declare each dependency in your own terms, import nothing that implements it, and below a root receive what you need. This document is the single home for the rest: what a root passes down, our own layers, the strict import rule, adapters and the exemptions.
- **Why:** eight reviews of #372 kept finding the same rule stated twice with two answers. Other documents now link here instead of restating it.

## What a root passes down

- **Configuration comes from the root.** The owner decided this on #372 on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630041482)): "i'd prefer that a constant value be passed down from the compositional root instead of imported within the layer even if the constant is defined inside of domain. this makes testing the components at with different constants feasable. i recommend a pattern where these types of constans are considered configuration values for the lower level components and even suggest standarizing a pattern where config objects are regularly used as props to a react component or args to a function."
  - A configuration value is "a limit, size, duration or threshold that could be set differently". Out of scope: "fixed wording, and an invariant of a module's own logic used inside that module."
  - **A value defined in the module counts too.** The coordinator decided this in the session after #372's review of 5516b9b, reading the owner's "passed down from the compositional root". Code below a root neither imports nor hard-codes one.
  - So `react.md`'s rule to keep a value that's the same in every deploy a constant in its module was replaced on 2026-12-11.
  - **Mark Seemann agrees that values are dependencies:** "Primitives are dependencies, too. It doesn't really matter whether or not they are polymorphic." ([Primitive Dependencies](https://blog.ploeh.dk/2012/07/02/PrimitiveDependencies/), 2012). His example is a configuration value setting a chart's size. Checked 2026-12-11.
- **Injected services come through a `deps` object.** The owner decided this on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630296683)): "similar to the config pattern i'm also a fan of a deps pattern where a deps object is passed into a react component or function hold all dependency injected services."
  - That the root builds `deps` once, and that `config`, `deps` and `slots` stay apart, are from the coordinator's write-up of that decision.
- **One value or one service may be a plain prop.** The owner softened both rules on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631127091)): "sometimes if a function or component only recievies one dep or config value then following least power and earned complexity adives that we not wrap the single config value or single dep in objects though, this does not mean a deps or config object can never only contain a single member. though, if there ever is more than one dep or config value then then deps and config objects are needed."
  - That replaced the coordinator's earlier session call that a value goes in `config` even when it's the only one.
  - `RoomFull`'s one value, `mostPhones`, stayed in a `config` object on 2026-12-11, since a single-member object is still allowed. Changing it would have touched its stories and tests for no gain.
- **A configuration value has no default.** The coordinator decided this in the session on 2026-12-11, in line with the owner's configuration decision. The [record](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631127091) of the owner's softening says it's unchanged: "configuration still comes from the root with no default".
- **No default for a service or collaborator passed in, anywhere.** The coordinator widened "no default" to this in the session on 2026-12-11, after #372's review 10.
  - Before, only code inverted for a collaboration test had no default for a collaborator, store or service.
  - Principle 1 already bans importing a collaborator's implementation from any module. The strict rule bars every service source below a root. So a default couldn't be written there anyway.
  - The one new reach is a service parameter inside a layer. On 2026-12-11 nothing in the code had one with a default.
- **Slots invert; deps inject, and are inverted by owning their type.** The owner clarified this on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630777272)): "to be explict slots are dependency inversion and deps are dependency injection".
  - Asked whether `deps` are still declared in their own terms, the owner answered "yes, deps still declared in their own terms" ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630997960)).
  - The owner then added "slots are more of a react term. not every dependeny inversion must use it" ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630997960)). So `slots` are React's, and principle 1 defines inversion in general.

## Our own layers and libraries

- **Our own layers only, superseded by the split by kind below.** The owner decided this on #372 after its second review ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7628378559)):
  - The rule covers types from `src/sync/` and `src/services/`, "which change with us".
  - "Standard web-platform interfaces are stable, so a `Pick` of one is still fine."
  - Segregation still applies to a platform type, so principle 1 asks for a `Pick` holding only what the code uses. That was #372's third review, on 2026-12-11.
- **Then libraries, split by kind.** The owner decided this on #372 after its fourth review, on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7629136332)):
  - **In scope:** our own layers, plus "any third-party library that implements an effect: I/O, storage, network, time or randomness". The owner's examples were "Yjs, Liveblocks, an HTTP client, an IndexedDB wrapper or an analytics SDK".
  - **Out of scope:** "library vocabulary types, which are the framework's or language's own terms, such as `ReactNode`, React's event types, `ComponentProps`, `Temporal.PlainDate` and zod's types".
  - **Platform interfaces** "stay exempt even though they do I/O. A library's interfaces don't get that exemption."
- **Why by kind:** dependency inversion is about volatile dependencies. A library that does I/O changes with its service and its versions. Vocabulary types are the terms the code is written in, so they aren't volatile.
- **Martin makes the same exception for stable concrete types.** Ignacio Herrera's [Architect Handbook notes on DIP](https://herrera-ignacio.github.io/architect-handbook/legacy/principles/solid/dip) quote both of these sentences without crediting them. They were checked on 2026-12-11.
  - "It is the _volatile_ concrete elements of our system that we want to avoid depending on".
  - "We tend to ignore the stable background of operating system and platform facilities when it comes to DIP".
- **The book wasn't read, and Herrera's page names neither book nor chapter.**
  - That both are from chapter 11 of _Clean Architecture_ (2017) is from a web search's excerpts on 2026-12-11.
  - So is Martin's example of Java's `String`, which is concrete but stable.
- **Brett L. Schuchert's [DIP in the Wild](https://www.martinfowler.com/articles/dipInTheWild.html)** (martinfowler.com, 2013) agrees on `String`: "When your system uses the String class, you probably do not invert that dependency." Checked 2026-12-11.
  - **He argues that a general-purpose library's interfaces belong behind an interface of your own,** such as JDBC's and a logging API's: "using any of these interfaces is probably still a violation of the DIP".
  - **The rule agrees with him for infrastructure libraries.**
  - **The web-platform exemption remains the owner's choice,** for the platform's stability.
- **Adapters and service modules.** The owner decided these on #372 on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630041482)):
  - "An adapter may name its library." "Code that uses the adapter declares the interface in its own terms. This matches the existing rule for adapters over globals."
  - "Server-side service modules under `app/api/_<name>/` count as our own layers".
- **A service module holds state or does I/O.** The owner decided that `app/api/_request-limits/` is one on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630346274)), since it holds the rate limiter's state and reads the clock. The definition by state or I/O, not by path, was the coordinator's session call after the review of 5516b9b.
- **Every module under `app/api/_<name>/` is a service module, from #370.** The owner offered two ways for the check to know one on [#370](https://github.com/DetweilerRyan/split/issues/370#issuecomment-7630662214), 2026-12-11: "Either list them in the check's config, or make the check cover every `app/api/_<name>/` module and give each pure shared module a home outside `app/api/_<name>/`." The session chose the second on 2026-12-12:
  - **A list would drift.** A new service module would pass unchecked until someone added it, and the list is the kind of exception the owner ruled out.
  - **Nothing had to move.** On 2026-12-12, `_liveblocks/` called Liveblocks, `rateLimit.ts` kept the limiter's hits, and `readCapped.ts` read a request's body from its stream, which is I/O.
- **Pure functions move out of our own layers.** The owner decided this on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631379838)): "go with option 1, move them out and also consider moving some to the utils folder. normailzeIp seems like a good candidate for the utils folder to me".
  - The record sums it up: what's left in those layers is effects, state, and what a root wires together. So the strict rule needs no exception, and no pure function is injected.
  - It withdrew the coordinator's earlier session calls that pure functions come through `deps`.
- **The document names no real library,** as [single source of truth](../prose/single-source-of-truth.md#referencing-code) asks. It says "a library that does I/O, storage, network, time or randomness".

## The strict import rule

- **Strict in `app/`.** The owner decided on #372 on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7629558075)):
  - "Code in `app/` below a composition root imports nothing from `src/sync/` or `src/services/`, values included."
  - "The earlier allowance in this PR for 'a value that implements nothing' is withdrawn."
  - The owner's "or move to a layer the code may import, such as `src/domain/`" was later overridden for configuration, which comes from the root wherever it's defined.
- **The strict rule covers all UI.** The owner widened it on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630346274)) to `app/`, `src/components/` and `src/hooks/`. On 2026-12-11, nothing in `src/components/` or `src/hooks/` imported from our own layers.
- **Tests and stories are exempt,** as the owner decided on [#370](https://github.com/DetweilerRyan/split/issues/370#issuecomment-7627873015): "They set up cases with the real store, the way a root does."
- **A page or request handler is a root,** so the rule doesn't reach it. That's from _core and shell_'s definition of a root.
- **On 2026-12-11, no check enforced the rule.** [#370](https://github.com/DetweilerRyan/split/issues/370) was open to add one. `.oxlintrc.json`'s `no-restricted-imports` already kept Yjs and Liveblocks out of `app/`, apart from `app/api/` and tests.
- **From #370, on 2026-12-12, rev-dep checks it.** [Dependency direction's sidecar](dependency-direction.meta.md#nothing-below-a-composition-root-imports-our-own-layers-370) says why that tool, and what its tests cover.
- **The check exempts by name, with no list of files,** the owner's decision on [#370](https://github.com/DetweilerRyan/split/issues/370#issuecomment-7627873015), 2026-12-11, restated in the later comment that replaced its `useRoomProvider` instruction: "Whichever you pick, the check exempts by name or not at all, with no list of exceptions." A list of files would grow by one each time code needed a way round the rule.
- **Test helpers are exempt with tests and stories,** from the owner's scope for #370, as the coordinator relayed it in the session on 2026-12-12: "Exemptions, by name only: composition roots, the slot-rendering module `react.md` allows (`roomSlots.tsx`), tests, stories and test helpers." The owner accepted it on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441), 2026-12-12. _Earned complexity_ already counted a helper as a root.
- **A container's slots module is exempt,** from #370's description: files "other than composition roots (`*.root.tsx`) and the files `react.md` lets a root share (such as `roomSlots.tsx`)". To exempt it by name, `roomSlots.tsx` became `RoomView.slots.tsx` on 2026-12-12, and [React](react.md#containers) names the module `<Name>.slots.tsx`. [React's sidecar](react.meta.md#containers) says why that name. The owner accepted the name and the rename on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441), 2026-12-12.
- **`useRoomProvider` broke the written rule on 2026-12-11.** It's below the room's root and imports from `src/sync/`. #370 was first to give it a `.root` name, making it part of the root.
- **The owner then left the choice to the principles,** on [#370](https://github.com/DetweilerRyan/split/issues/370#issuecomment-7633869813), 2026-12-11: "for `useRoomProvider`, consider either option, inversion or conversion to a root, and pick the one the principles favour."
- **It was inverted, on 2026-12-12, the session's call.** The code that loads the room takes a loader, `(roomId: RoomId) => Promise<Room>`, and the root passes `getRoomProvider` bound to its platform. The reasons, by principle:
  - **_Core and shell_ and [React's hooks rule](react.md#hooks):** code below a root takes the outside effects it uses as arguments. Loading the room is such an effect.
  - **_Earned complexity_ doesn't count a service's parameter as a seam,** and a test fakes the loader. Until then the code had no test, since a root gets none.
  - **_Deep modules_:** the per-room cache and the error it throws stay behind a small interface, out of a file whose job is wiring.
  - **Not taken: a `.root.tsx` name for the loading code.** React's naming rule now allows one for a part of a root's wiring, and on 2026-12-12 `RoomApp.root.tsx` was one. The cache isn't wiring: it's logic with a contract, a room keeping its first load, which _core and shell_ keeps out of a root and which a root's lack of tests would leave unchecked.
- **The cache is a plain function, `createRoomLoads<Room>()` in `roomLoads.ts`, and the root calls `use()` on what it returns.** The session's call on [#377](https://github.com/DetweilerRyan/split/pull/377), after its first review, on 2026-12-12.
  - **The first version returned a hook from the factory,** which [React](react.md#containers) and React's rules of hooks forbid: a hook isn't a value to pass around.
  - **With the cache a plain function, a hook around it would only call `use()`,** a pass-through that _deep modules_ removes. So `useRoomProvider` went, and the root calls `use(openRoom(roomId, services.loadRoom))`.
  - **It's generic,** so the root gets the provider's full type without the module naming it. A module-level `Map` can't hold a type parameter without a cast, which _honest types_ refuses, so the factory makes the map. The root makes one cache, at module level, and each test makes its own.
  - **Editing the root in `next dev`, or any module it imports that isn't a component, empties the cache,** since Fast Refresh runs the root's module again. The room's provider survives on `globalThis`, so the next render gets the same provider after a moment's suspense. Not taken: a module of its own for the cache, which would need a root's name to import `RoomProvider`, and would only spare that moment in development.
  - **A failed load rejects with a `RoomLoadError`, which keeps the loader's error as its `cause`,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#discussion_r4899596895), 2026-12-12: "let's make this a custom error so that we may use instance of checks in the future." It follows `ServerNotSetUpError`: an `Error` subclass with its own `name`, exported from the module that throws it.
  - **It carries the room's ID,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7656764652), 2026-12-12, after the owner asked "let's store the room id on the error as well as in the error message" ([comment](https://github.com/DetweilerRyan/split/pull/377#discussion_r4899729720)). It keeps the ID in a private field with a getter, so it's read-only at runtime, as the owner decided next ([decision](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7656862903)). Its message names the room in quotes, and gives no step for the person, since it's for whoever debugs the error: the session's call after the review of df0ee8f.
  - **The general rule for errors moved to [#380](https://github.com/DetweilerRyan/split/issues/380),** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7657053080), 2026-12-12. #377 first added it to Error handling, with a room-ID rule in Sync. #380 designs the error and logging rules together.
  - **No `code` field,** the session's call on #377, on 2026-12-12: `name` and `instanceof` already tell it from another error, and nothing reads a code.
  - **It never forgets a room,** so a tab holds every room it has opened until it closes. The owner chose to fix that in a follow-up, [#378](https://github.com/DetweilerRyan/split/issues/378), and to merge #377 with the cache as it is ([decision](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7656550986), on [the review comment](https://github.com/DetweilerRyan/split/pull/377#discussion_r4899625758), 2026-12-12).
    - **#378 made it forget,** on 2026-12-13: `createRoomLoads` builds on `createRetainedCache` in `src/utils/`, takes its loader and scheduler in `deps` and its delays in `config` from the root, and lives on `globalThis`, as [Next.js's sidecar](nextjs.meta.md#fast-refresh) says. `useRetained`, beside the root, retains a room from commit to unmount. A room is disconnected 5 s after nothing shows it and Liveblocks has every edit this phone made, or has given up on it, and left 2 minutes after nothing shows it, synced or not: the owner's "5 s disconnect, 2 min cache", "Wait for sync" and "Stop after 2 minutes", on [#389](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666673403) ([sync](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666754622), [cap](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7667072705)), 2026-12-13.
  - **Its tests are unit tests,** since it has no React. Until #378 they checked that a room kept its first load and that a failed load stayed failed. Since #378, a failed load is dropped 5 s after it fails, so opening the room again retries, the owner's decision on #378. They check that through the function itself, not through React retrying a render after an error.
- **Not taken: the loader returning `RoomView`'s `RoomConnection`.** The session's call on 2026-12-12. The root also passes `provider.store` to the room's slots, whose components need more of the store than `RoomConnection`'s `RoomStore` holds, such as the items' and the editor's methods. So the loader returns the whole `RoomProvider`, which the root may name.
- **Only roots import a root,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7643881005), 2026-12-12. The question was: "any file named *.root.tsx is exempt from the check, and anything may import it … Close it?" The owner chose "Only roots import a root". `app/RoomApp.tsx`, which lazy-loads the room's root, became `app/RoomApp.root.tsx`, "since it's part of the wiring".
- **Setup files are exempt by name,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7643881005) the same day: "The check exempts `*.setup.ts` and `*.global-setup.ts` the way it exempts tests, which matches `nextjs.md`'s list of roots."
- **The check covers all of `app/` and `src/`,** the session's call on #377, after its first review, on 2026-12-12, so a barrel outside the UI folders can't pass the layers on. [Dependency direction's sidecar](dependency-direction.meta.md#nothing-below-a-composition-root-imports-our-own-layers-370) has the case.

## What #372 changed, and what it left

- **On 2026-12-11, #372 moved:**
  - `useReceiptStore` from `src/sync/` into the room's view, taking a store it declares;
  - `MOST_PHONES_IN_A_ROOM` to the root, which passes it to `RoomFull` in a `config`;
  - the encoded seed to the MCP route, which passes it to `createReceiptRoom`;
  - `isServerNotSetUp` into `app/api/_liveblocks/`, which each route passes to its module as `isNotSetUp`;
  - the guards' rate limiter, capped reader and clock into `deps`;
  - `normalizeIp` to `src/utils/`, which the guards import directly;
  - `EMPTY_SNAPSHOT` to the store's test helper, since only tests used it.
- **Configuration values left on 2026-12-11,** for [#373](https://github.com/DetweilerRyan/split/issues/373). Under the one-versus-many rule, code with one may take it as a plain prop.
  - `TOAST_MS` in `useToast`, `REFUSAL_GAP_MS` in `IdentityModal`, and `STATUS_SETTLES_MS` in `useSettledStatus`;
  - the MCP guard's `LIMIT`, `WINDOW_MS` and `MAX_BODY_BYTES`, and the token guard's `LIMIT`, `WINDOW_MS` and `MAX_TOKEN_REQUEST_BYTES`;
  - `KEPT` in `shortRoomLink.ts`;
  - for #373 to judge: `RATE_TTL_MS` in `src/services/`, `LIVEBLOCKS_CALL_TIMEOUT_MS`, the rate limiter's `MAX_KEYS`, and `MAX_ITEMS`, `MAX_ROSTER`, `MAX_TEXT`, `MAX_ITEM_ID`, `MAX_MINOR` and `MAX_RATE`.
- **Services left outside `deps` on 2026-12-11,** for [#374](https://github.com/DetweilerRyan/split/issues/374). Under the one-versus-many rule, code with one may take it as a plain prop.
  - `createReceiptRoom`'s services, passed as positional arguments;
  - `useActiveIdentity`'s;
  - the room's components and hooks taking `store`, `scheduler`, `clipboard` or `now` as separate props or arguments;
  - `rateFetcher` in `ReceiptEditor`, `useExchangeRate` and `EditorServices`;
  - `useIdentity`'s `registrar` and `savedIdentity`;
  - `RoomView`'s `provider` prop, and its `services` object;
  - `sources` in `getExchangeRate` and `refreshExchangeRate`;
  - `sessionUserId`'s `randomUUID`;
  - the `platform` objects passed to `getRoomProvider` and `liveblocksAuthEndpoint`;
  - `src/services/` and `src/sync/` functions taking `fetchRate`, `now` or `storage`.
- **`isServerNotSetUp` stays in `app/api/_liveblocks/`.** The coordinator decided in the session on 2026-12-11 that a predicate classifying a service's own errors is part of its interface. On 2026-12-11, the routes passed it as a member of `RoomHost` and `RoomTokenGranter`. That day only the MCP route, a root, called `seedUpdate` in `src/sync/`, so it needn't move either.

## What #373 and #374 changed, and what they left

- **On 2026-12-12, #373 moved these configuration values to the roots:**
  - the toast's duration, the bar's status settling time, the joining field's refusal gap, the short link's length and the exchange rates' freshness, to the room's root;
  - each guard's body cap, limit and window, into a `config` object each route builds;
  - Liveblocks' call timeout, which was a default parameter, so each route sets its own beside its `maxDuration`.
- **#373 judged these out of scope on 2026-12-12, the session's calls:**
  - **The rate limiter's `MAX_KEYS`:** it bounds the module's own shared map. Passed per call, two callers could disagree about one map. A factory would redesign the limiter's state, which no caller needs.
  - **The seed's and the amounts' limits,** `MAX_ITEMS`, `MAX_ROSTER`, `MAX_TEXT`, `MAX_ITEM_ID`, `MAX_MINOR` and `MAX_RATE`: invariants of the domain's schemas and arithmetic, used only inside `src/domain/`. `MAX_MINOR`'s exactness depends on `MAX_ITEMS`.
  - **Share's `faceCap`:** its stack's offsets and widths are fixed Tailwind classes, one per slot, so another cap needs other classes.
  - **The scheduler's `MAX_DELAY_MS`:** the browser's own timer limit.
  - **Tailwind durations,** such as the invite card's `duration-300`: styling, which [React](react.md#motion) keeps in tokens and classes.
  - **`MIN_TIP`, which the amount field imports from `src/domain/`:** a domain invariant, that a tip can't be negative, not a value to tune. Wording elsewhere that uses it, such as the seed's error messages, doesn't make it configuration.
- **Each route keeps its own Liveblocks call timeout,** the session's call on 2026-12-12. Each sits beside its route's own `maxDuration`, which it's chosen to fit, and only a root may hold it.
- **On 2026-12-12, #374 moved into `deps` each set of two or more services, apart from those listed below:** `RoomView`'s, `ReceiptEditor`'s, `roomSlots`', `useIdentity`'s, `useActiveIdentity`'s, `useExchangeRate`'s, `createReceiptRoom`'s, `sessionUserId`'s, the exchange rates' sources, and the platforms of `getRoomProvider` and `liveblocksAuthEndpoint`.
- **#374 left these, by the one-versus-many rule or as adapters, on 2026-12-12:**
  - code with one service, such as `RoomItems`' store, `RoomBar`'s and `IdentityModal`'s scheduler, `useSharing`'s clipboard and `issueRoomToken`'s issuer;
  - adapter factories given the global's own object, such as `createScheduler(window)` and `rateSources(window)`, which [React's browser APIs](react.md#browser-apis) shapes;
  - the receipt store's `doc`, which is what the store adapts, not a service it calls;
- **The exchange rates' deps are named `ExchangeRateDeps`, for the module,** the session's call on 2026-12-12, which [Naming](naming.md#a-dependencys-type) now allows. Its sidecar says why.
- **Members that read, write or follow one resource count as one service,** the session's call after #381's second review, on 2026-12-12. The owner kept it on 2026-12-12, answering "one service in a deps object".
  - **The same answer put `createSavedIdentity`'s `device` in a `deps` object,** as `deps: { device }`. Its `storage` and `subscribe` follow one resource, the device's storage, so they're one service.
  - **Not taken: the session's earlier call to keep `device` a plain parameter,** by _least power_. A `deps` object may hold one member, and the owner chose that here.
- **Plain data stays out of `config` and `deps`,** the session's call on 2026-12-12. The page's origin and Liveblocks' base URL are neither a limit nor a service, so each is a plain prop or parameter.
- **Each piece declares its `deps` in its own words,** so a caller builds the object its callee names, such as `{ registrar: connection, savedIdentity }`. Not taken: one member name for every level, which would tie each hook's words to its caller's.
- **Code below a root may build a callee's `deps` from members it was given, and a hook depends on the members, not the object.** The coordinator's call in the session after #381's first review, on 2026-12-12. Only the root's own objects need one identity, so the rule about building once stays the root's.
  - **After the second review, the same day, the session's calls widened and narrowed it:** it covers `config` too, and the root builds once each object "it passes".
  - **It covers the object built for a hook or function, whoever builds it,** the session's call after the third review, the same day. `RoomView`, a component, builds `useIdentity`'s `deps`. The second review's wording limited who builds instead, which that broke.
  - **For a child component, the code takes the child in first,** by _earned complexity_. Where it must carry the child's dependency anyway, it passes on what it was given, in its own terms, and builds no object for the child.
  - **A hook or effect lists members, never the object,** with `[deps]` as the wrong example.
- **An environment setting is plain data,** the coordinator's call after the same review. [Next.js](nextjs.md) already has a root read the environment and parse it with `src/env.ts`.
  - **After the second review, the session limited it to a setting that isn't a configuration value,** such as a URL. A configuration value read from the environment is still configuration. After the third review, the line names "a configuration value" instead of repeating its four kinds.
- **The room's root builds its `deps` and slots in a `useState` initializer after `use()`,** so each keeps one identity. The coordinator gave the reason after the same review: `key={roomId}` mounts a new root for each room, a mounted component keeps its state, and `openRoom` never forgets a room. Fast Refresh keeps that state too, so an edit to the slots' config shows only after a reload.
