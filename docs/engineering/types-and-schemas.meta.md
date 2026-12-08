# Types and schemas: reasons and decisions

Why the rules in [types and schemas](types-and-schemas.md) are as they are, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

## Where a type lives

- **Decided by the owner** in review on [#42](https://github.com/DetweilerRyan/split/pull/42#discussion_r4649801912): "i'm not a big fan of making files just to hold types and/or their zod schemas. I prefer to leave types defined where their state is defined."
- **Reason:** a type beside the code that makes the value is read and changed together with it. A separate types file splits one change across two places.
- **Applied:** #42 moved `RoomId` from `src/types/roomId.ts` into `src/store/seedCodec.ts`. [#43](https://github.com/DetweilerRyan/split/issues/43) moved `src/types/receipt.ts` into `src/store/useReceiptStore.ts` and `src/types/seedSchema.ts` into `src/store/seedCodec.ts`, and deleted `src/types/`.
- **Not taken:** a shared `src/types/` folder, the layout the repository had before #42.
- **Amended on [#94](https://github.com/DetweilerRyan/split/issues/94): domain types live in `src/domain/`,** and the sync layer that builds their state imports them. The issue's body, which the owner keeps, says: "Amend it to say domain types live in `src/domain/`, and the store builds them." It followed the owner's question in the session on 2026-11-24, [recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7121899237): "maybe store/ needs to be moved into domain??". `store/` mixed the receipt's rules with React, Yjs, the providers and browser storage, so it was split rather than moved, and the owner chose "Rename to src/sync/" for what remained, [recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375).
  - **Reason:** a type that states a business rule is read with that rule, not with the Yjs code that fills it in. In the store, a domain module such as `src/domain/receipt/math.ts` had to import its input type from the sync layer.
  - **Why types still don't get files of their own:** the reason from #42 holds. A type is read and changed with the code beside it, and the amendment only changes which code that is for a domain type: its rules, not the store that builds it. A types-only file in `src/domain/` would split one change across two places, as `src/types/` did.
  - **`RoomSnapshot` moved whole,** its `connection` and `peers` fields included, though they describe the sync layer's state. The issue's table put the type in `src/domain/receipt/`, and splitting it would change every component that takes a snapshot. Reopen it if the sync fields grow.
- **The seed schema's home was provisional, and #94 reopened it.** The owner chose `seedCodec.ts` "for now" in the session on 2026-11-21, [recorded on #43](https://github.com/DetweilerRyan/split/issues/43#issuecomment-7056479709); the alternative was a `src/store/receiptSeed.ts` holding the schema and `validateSeed`. On #94 the schema and `validateSeed` moved to `src/domain/receipt/receiptSeed.ts`, and `RoomId` with its parsing and creation to `src/domain/room/roomId.ts`. Compression, room URLs and hashes, and `hydrateFromSeed`, which writes into a Yjs doc, stayed in `src/sync/seedCodec.ts`.

- **Amended on [#134](https://github.com/DetweilerRyan/split/pull/134): a generic type helper goes in `src/utils/`,** one per file. #134 first copied `DeepReadonly<T>`, a deep-readonly type, into three property tests, since this rule bans a file of only types. The owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/134#discussion_r4690469589): "i'm thinking that frozen should be moved into a shared type utilty".
  - **Reason:** #42's reason is that a type is read and changed with the code that makes its value. A generic helper such as `DeepReadonly` describes no value of the app's and has no rules to sit beside, so it has no such code. Copies would drift instead. It's a type-level counterpart of a `src/utils/` function, and [code layout](code-layout.md)'s rule for that folder, a helper that knows nothing about receipts, money or rooms, fits it.
  - **Still not taken:** a shared folder for the app's own types, or a file holding a domain type away from its rules.
  - **In `src/utils/types/` since #152,** as the owner asked in the session on 2026-11-25, [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7174213647): "since we're in here let's go ahead and make a utils/types folder too", beside the `src/utils/schemas/` the owner asked for in the same review. It holds only generic type helpers, which describe no value of the app's, so #42's reason against a types folder, a type kept away from the code that makes its value, doesn't reach it.
  - **Named `DeepReadonly`,** not `Frozen`, its first name, as the owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/134#discussion_r4690506588): "let's rename this to DeepReadonly". The name says what it does: TypeScript's own `Readonly`, at every level instead of one.

## A schema owns its type

- **Decided by the owner** in the session on 2026-11-21, [recorded on #43](https://github.com/DetweilerRyan/split/issues/43#issuecomment-7056462985): "always use z.infer never duplicate a handwirtten type with it's zod schema. it is recommened that the inferred type be exported by the module so that callers don't have to use z.infer."
- **Reason:** a hand-written copy of a schema's type can drift from the schema, and the compiler won't notice when it does.
- **The export is recommended, not required,** in the owner's words.

## `type`, not `interface`

- **Decided by the owner** in the session on 2026-11-25, [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149066406): "go with type, add it to 132".
- **Reasons:** unions, discriminated unions and `z.infer<…>` must be `type`s, so one keyword covers every type here. A `type` can't merge with another declaration of the same name by accident. An object `type` is assignable to `Record<string, unknown>`, which an `interface` isn't. What `interface` adds, `implements` and declaration merging, matters for class-based and published APIs, and this codebase is functions-first and not a library. Matt Pocock argues for `type` by default ([Total TypeScript](https://www.totaltypescript.com/type-vs-interface-which-should-you-use)).
- **Not taken: `interface`,** typescript-eslint's default and love's and antfu's choice. TypeScript's performance guide prefers `interface … extends` to `&`, since it caches interface relationships; `extends` reports an incompatible property where it's declared, where `&` gives `never`; and editors show an interface's name.
- **What would reopen it:** a deep `extends` hierarchy where checking gets slow. An `interface … extends` with a per-line disable and its reason covers that case.
- **Applied** on #132: 37 `interface`s, none with an `extends`, rewritten by oxlint's fixer.

## Values with rules

- **Asked for by the owner** in a Claude Code session on 2026-11-30. They had noticed that `RestaurantModal` parses the purchase date. They said: "i'd prefer that all state be fully parsed validated and typed (to prove the validation) as early as possible preferably and by default using zod." Filed as [#183](https://github.com/DetweilerRyan/split/issues/183), whose [rule](https://github.com/DetweilerRyan/split/issues/183#the-rule) this section follows.
- **Reason:** [#183's survey](https://github.com/DetweilerRyan/split/issues/183#what-the-survey-found) found that schemas mostly stopped at "a string", so values were parsed again later, by different rules.
  - `purchasedAt` was parsed at render by both `AppBar` and `RestaurantModal`.
  - The website was trimmed in three places.
  - The currency was normalised in five places, by three rules, and an invalid code silently became USD.
  - The rate had four rules: positive in the seed, re-checked in hydration, any number in the store, and `> 0` in `math.ts`.
- **`Temporal`, never `Date`,** from [#183's mechanism](https://github.com/DetweilerRyan/split/issues/183#the-mechanism). The purchase time is a wall-clock time with no time zone, as a receipt shows it, and the rate date is a date alone. `Temporal` has a type for each, `PlainDateTime` and `PlainDate`, where a `Date` is always an instant.
  - **Lint refuses `Date`** as a value, through `globalThis`, `window` or `self`, and as a type. A library that hands over a `Date` gets a line-level exception.
  - **`performance.now()` measures elapsed time,** as the toast and the rate limit do since #183's first pull request, which chose it. It's monotonic, so a clock change can't make a wait negative.
- **Widened from ids,** whose brands (below) already applied "parse once where it enters". The ids' heading stays, as a subsection, so links to its anchor still work.
- **A free-text field that doesn't decode keeps its raw text, and an enum-like field falls back.** The owner decided this on 2026-11-30, [recorded on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530). A fallback such as `''` hides what the receipt or a peer wrote, so nobody can see or fix it. As Ink & Switch's Cambria warns, "old code can delete data it isn't aware of", as the decision cites. An enum-like value that isn't on the list, such as an unknown currency code, is nothing a person can act on. The receipt's math needs a value.
- **Amounts keep their text, and totals count one that doesn't decode as 0.** The owner chose this for #183's second pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7318696090)): "Tips, bank, items" and "Count it as 0, marked". Decision 1 had named amounts among the free-text fields. #183's second pull request first had them fall back to 0, and an independent review found it.
  - **The rate stays `null`** when it's missing or doesn't decode, since a refresh replaces it.
  - **A display currency that doesn't decode reads as none,** since it's enum-like. On `main`, one such as `dollars` converted to USD.
- **A seed holding a value that doesn't decode is refused.** The owner chose "Refuse the seed" for #183's fourth pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7326326592)). It covers the website, phone, purchase time and rate date.
  - **Why:** the error names the field and the form it expects, so an agent calling the MCP tool can correct the seed.
  - **Not chosen:** keeping the text, which the room would show marked, as decision 1 does for a stored value; and dropping the field.
  - **Unchanged:** a blank value still means not printed. Amounts must be numbers, and currencies ISO 4217 codes, as before.
  - **The website's description no longer offers an email,** since the schema now refuses one.
  - **Where a refused seed goes,** as the owner chose after the independent reviews ([decisions](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7327151099)):
    - **An old room link doesn't open,** and says why, as an ingest link does. On `main`, it opened the room without the seed.
    - **The import dialog's alert names each refused field,** so the person can correct the text.
    - **A seed left in `sessionStorage` by the old version is refused too.** Only a seed in flight during the deploy can be one, and opening its link again explains it.
- **`{ kind: 'empty' }` beside `valid` and `invalid`:** #183's first pull request proposed it, and the owner confirmed it on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7315562760)): "go with option A". A blank field is neither valid nor invalid; it read as `''` before #183's second pull request, and the UI showed nothing. Folding it into `invalid` with `raw: ''` would hide a third state inside one kind, which _honest types_ rules out.
- **`parsedFieldGenericSchema` is a transform, not `.catch()`.** zod 4.6.7's catch callback gets the raw input, as checked for #183, so `.catch` could keep it. A transform reads all three cases in one function, a blank value first, rather than splitting them between a codec and its catch.
- **A stored value that isn't text keeps its content as its raw text.** An object, an array or a boolean reads as its JSON, and anything else as `String` gives it.
  - **Why:** it had read as `''`, hiding what a peer stored until someone wrote over it. The owner's [decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530) is that a peer's value isn't hidden and then overwritten.
  - **Found by** an independent review of #183's first pull request.
  - **`parsedFieldGenericSchema` only reads.** Its transform runs one way, so a write goes through the bare codec.
- **The never-parse-in-render rule lives in [components](components.md#code-design-principles),** which owns how a component handles values; this document points to it. [`render/no-parse`](../../scripts/lint/render.md) checks it.
- **What would reopen it:** a free-text field whose raw text the UI can't show. Or an enum-like field whose stored value a person needs to see.

### The environment

- **One schema in `src/env.ts`,** from [#183's plan](https://github.com/DetweilerRyan/split/issues/183#the-prs) for its fifth pull request. The survey found the Liveblocks key read in two places, and the signalling URLs never checked.
- **A malformed variable fails the build.** The owner chose "Fail the build" ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7331304415)).
  - **Why:** a typo in a deploy's settings stops the deploy, with the variable named, rather than shipping an app that can't sync.
  - **Not chosen:** falling back to the defaults with a console warning.
  - **Research,** as the decision cites: [t3-env](https://env.t3.gg/docs/nextjs) checks the environment in `next.config` the same way. It wasn't added, as no dependency was needed.
- **Literal `process.env.NAME` reads,** since Next inlines a `NEXT_PUBLIC_` value only there, [as its docs say](https://nextjs.org/docs/app/guides/environment-variables). A build with both set, checked for #183's fifth pull request, inlined both values into the client chunk.
- **The key's form is `pk_` and at least one more character, with no space.** Liveblocks' own check, in `@liveblocks/core`, refuses a key that doesn't start `pk_`. A bare `pk_`, or a key with a space, can't be a real key, so the build refuses those too.
- **A signalling URL may be `ws://` only to this machine,** since the end-to-end tests run y-webrtc's local server at `ws://localhost`. A browser refuses `ws://` to any other host from an HTTPS page, so a build that allowed one couldn't sync. An independent review found this.
- **The provider's rate must be a JSON number,** as on `main`. The rate's codec also reads text, such as `'0x10'` as 16, which no provider sends, as an independent review found.
- **It lives at `src/`'s root, as `src/env.ts`,** where t3-env's convention puts it. The owner chose it over `src/sync/`, a new `src/config/` layer and `src/utils/` ([decision](https://github.com/DetweilerRyan/split/pull/221#issuecomment-7334178620)). Settings aren't sync's concern, and `src/utils/` holds only helpers that know nothing about the app.

- **`publicEnv` and `serverEnv()`,** the owner's answer on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050) to "should the env split be publicEnv, and secretEnv?": "yes, publicEnv and serverEnv()". A `SPLIT_ENV` variable naming the deployment was recommended against, and the owner accepted that.
  - **A function, checked when called:** `next build` runs without the secret key, and the browser loads `env.ts`. A missing key gives the MCP tool an error, not a failed build or page.
  - **The secret key's form is `sk_` and at least one more character, with no space,** matching the public key's check. The dev server's `sk_localdev` fits it.
  - **It reads `NEXT_PUBLIC_LIVEBLOCKS_BASE_URL` too,** so the server reaches the same Liveblocks server the browser does.
  - **Since [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908), a Vercel production or preview build checks it too.** The reasons are in [deployment.meta.md](deployment.meta.md).
- **The document's scope,** set by the owner on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497948577): it "is about how to use typescript types and zod schemas". The deploy rule had gone here, and moved to `deployment.md`, with its principle in `error-handling.md`.

## Ids and the strings built from them

- **Branded ids:** asked for by the owner on [#37](https://github.com/DetweilerRyan/split/pull/37#discussion_r4649349619) ("can we use a branded type or a string template type via zod to better type the key?"), filed as [#40](https://github.com/DetweilerRyan/split/issues/40) and done in #42. A brand stops a plain string, or a key built from an id, from being passed where an id is expected.
- **Which ids parse:** the owner chose, on [#40](https://github.com/DetweilerRyan/split/issues/40#issuecomment-7055361953), to accept only the forms the app has generated and to reject any other string. The patterns and that decision are documented in `src/domain/room/roomId.ts`.
- **Template literal keys:** from the same #37 question. A brand guards the id; a template literal type guards each key's shape, so `localStorage` and IndexedDB names can't be built from an unbranded string or with the wrong prefix. `src/sync/seedCodec.test.ts` pins this with `@ts-expect-error` checks.
- **Not taken:** `z.templateLiteral` schemas for the keys. The keys are built by the app, never parsed from input, so a type is enough.
- **Participant and item ids:** asked for by the owner in the session on 2026-11-24 ("i'm thinking we should brand participant ids"), filed as [#124](https://github.com/DetweilerRyan/split/issues/124). Participant ids enter from the Yjs document, a seed's roster and the saved identity in `localStorage`, and item ids from the document and a seed, yet they were plain strings. The owner's choices, [recorded on #124](https://github.com/DetweilerRyan/split/issues/124#issuecomment-7152388153):
  - **"Only today's format":** a participant id is `p-` and one or more words of letters, marks and digits joined by `-`, the form `participantId` mints since #100. Ids from the older ASCII-only rule, such as `p-jos`, have that form. `p-` on its own, which that rule gave a name with no ASCII letter or digit, doesn't. Not taken: any string starting `p-`, which would keep `p-` and the collisions #100 ended.
  - **"Leave it out, and log it":** a participant, item or saved identity whose id doesn't parse is left out of what the app reads, a participant's claims with it, with a console warning naming it. The Yjs document and `localStorage` aren't changed, so a later fix can still read them. Not taken: leaving it out silently, as the seed decoder does with a bad field, which hides lost data; and keeping it, which needs the unbranded string past the entry point.
  - **"Yes, same PR":** `ItemId` too, parsed at the same entry points. Item ids never had a format, since the app mints `item-<time>-<random>`, presets use `item-0`, and a seed may give any text up to 64 characters, so an item id is any non-empty string up to 64 characters. A seed's empty item id is still accepted and read as `item-<index>`, as before, so no seed valid before is refused, and the schema the MCP tool serves is unchanged.
  - **The rule lives beside `participantId`,** in `src/domain/receipt/roomSnapshot.ts`, which is pure; the warnings are logged in `src/sync/`, the shell, as [core and shell](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks.
  - **What it drops:** a participant stored as `p-`, minted only for a name with no ASCII letter or digit before #100, or under any other id that isn't one, with its claims; an item whose stored id, or its key where the id isn't text, is longer than 64 characters or empty; and a saved identity that isn't a participant id, such as `p-`, which then reads as no saved identity.

## Codecs

- **zod codecs,** from [#183's mechanism](https://github.com/DetweilerRyan/split/issues/183#the-mechanism): one schema per value, `z.codec` in the installed zod 4.6.7, decodes the stored or typed form and encodes it back. The same schema serves reading Yjs since #183's second pull request. Since #183's third, it also serves writing Yjs and reading a form. Since the fourth, it also reads and writes a seed. So the rules can't drift apart.
- **The seed decodes once, where it enters.** `readSeed` replaced `validateSeed`, which threw an error, and `decodeSeed`, which returned `null` for the same seed. `hydrateFromSeed` writes the seed's encoded form, and no longer checks the currency or the rate again. The empty item id's default moved into the schema, so a decoded seed's ids are never empty.
- **zod-temporal 2.2.1,** approved by the owner on 2026-11-30, as [#183's approved dependencies](https://github.com/DetweilerRyan/split/issues/183#approved-dependencies) record: "i also approve adding zod-temporal." The rate date uses its `zt.plainDate()`. The purchase time's codec uses `z.codec`, since it ignores what follows the minutes, as the app always has. No `zt` codec does that.
- **Strings at every edge,** from [#183's mechanism](https://github.com/DetweilerRyan/split/issues/183#the-mechanism) and [risks](https://github.com/DetweilerRyan/split/issues/183#risks):
  - Yjs rejects `Temporal` objects.
  - **The server runs Node 26,** pinned in `package.json`'s `engines` as the owner decided ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)). Code the MCP route loads can then use zod-temporal, which reads the global `Temporal` when it loads, with no polyfill on the server.
  - `structuredClone`, and so IndexedDB, throws `DataCloneError` on a native `Temporal` object or a `URL`, as checked in Node 26 for this change. A polyfilled `Temporal` object clones to `{}`, silently losing the value.
  - React's props from a server component to a client one turn a `Temporal` object into a string, with only a development warning.
- **An output schema accepts only values that decode back to themselves:** this change's reading of the round trip that [property testing](testing/property-testing.md#when-to-write-one) names. Encode then refuses a value its text would lose, such as a purchase time's seconds, rather than dropping it silently.
- **A plain branded schema still counts as a codec** where the stored form is the domain type, as for ids. Wrapping it in an identity `z.codec` would add code that does nothing.

### The first codecs, on #183

Each decodes what the app accepted before it, so no stored value that read before is refused for a new reason, except as noted.

- **`CurrencyCode`:** as `isValidCurrency` decides, which is three ASCII letters, in any case, naming a current or historic ISO 4217 code. It's upper case once decoded.
  - **It accepted any three letters until #200,** since `Intl.NumberFormat` takes every well-formed code ([ECMA-402 §6.3](https://tc39.es/ecma402/#sec-currency-codes)). The owner decided on #200 to accept only the codes the app lists ([decision](https://github.com/DetweilerRyan/split/issues/200#issuecomment-7520660018)). A stored code it doesn't list now falls back, as an enum-like field does.
  - **The list is the app's own, not the runtime's,** as the owner decided on #257 ([decision](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7521863177)): "Fixed ISO 4217 list".
    - **Why:** `Intl.supportedValuesOf('currency')` is implementation-defined ([ECMA-402 §6.4](https://tc39.es/ecma402/#sec-availablecanonicalcurrencies)). Firefox and Safari list ICU's whole table, about 306 codes with historic ones and funds. Chrome and Node list about 160 current ones. With the runtime's list, a Safari peer could choose DEM, and a Chrome peer would read USD and could write a USD rate into the room.
    - **What it holds:** see [what `scripts/iso4217/` writes](../../scripts/iso4217/README.md#what-it-writes). It never drops a code, since a room keeps a code after SIX withdraws it: BGN moved to List Three on 2026-01-01.
    - **It's a JSON file, `iso4217.json`, not a TypeScript module,** as the owner chose on #257 ([comment](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7525169022)): "i'd prefer that it be a json file".
      - **oxCrap doesn't follow the import,** so `isValidCurrency` scores complexity 3 and needs no `@crap-allow`. As a module, the list was a table to oxCrap, and its membership test counted one branch per code: CRAP 309.
      - **That isn't the move [code-design-principles](code-design-principles.md) rules out, from #81:** turning conditions into a table to pass a CRAP limit. The codes were never conditions; they're SIX's data. The owner holds that a membership test against a list of data isn't branching, in the same comment, and [#263](https://github.com/DetweilerRyan/split/issues/263) asks oxCrap to count one as a single branch, whatever the list's size. Until it does, that document's "a membership test … is a branch" stands for tests against code.
    - **A valid code is a `CurrencyCode` wherever one is meant,** as the owner asked in the same comment: "a valid currency code should be a branded type". Only decoding makes one, as [Codecs](types-and-schemas.md#codecs) says.
      - **The lists and the region table are decoded once, when `currency.ts` loads,** so `listCurrencies`, `localeCurrency` and `defaultCurrencyCode` give `CurrencyCode`s without a cast. A code in them that didn't decode would throw at import, which every test that loads the module would show.
      - **`isValidCurrency` returns a `boolean`,** not a type guard: it's the check the codec decodes with, and a guard would mark a plain string, even a lower-case `eur`, as checked without making a `CurrencyCode`. `DEFAULT_CURRENCY`, the plain `'USD'`, is gone.
    - **A code the runtime doesn't know still formats,** as its ISO code with two decimals: ECMA-402 §6.3 and §16.5.1 say so, and Chromium 158 prints `SLE 1,234.50`.
    - **ICU lists 19 codes that aren't ISO 4217,** such as CNH, the offshore yuan, and old codes such as YUR. A room that stored one through Safari or Firefox's picker now reads it as USD.
    - **Not chosen:** the `currency-codes` package. It fails [Choosing and adding dependencies](dependencies.md)' maintenance check: one maintainer, and no release since 2.2.0 on 2024-10-23.
- **Purchase time:** as `parsePurchasedAt` in `mealInfo.ts` read it, including a space for the `T` and ignoring what follows the minutes. A union of a `Temporal.PlainDate` and a `Temporal.PlainDateTime`, each with its `kind`, says which was written, where `parsePurchasedAt` used a `Date` with a `hasTime` flag.
  - **A digit straight after the day or the minutes makes it invalid,** as the owner decided on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7301284873)): "go with your recommendations for both". `main` read `2026-11-245` as 24 November, and `T19:455` as 19:45. An independent review of #202 found it.
  - **It encodes only a value in the ISO calendar, in a year from 0001 to 9999.** The rate date makes the same check, now shared in `src/utils/isoDate.ts`. It had checked the year but not the calendar.
  - **What that let through:** a Hebrew, ROC or Buddhist value encoded with a `[u-ca=…]` annotation, which decode then ignored or refused. ISO year 0 or 10500, held in such a calendar, encoded too. An independent review of #183's first pull request found it.
  - **`parsePurchasedAt` decoded through it,** so the purchase time's rules were written once, until #183's second pull request removed it. The snapshot now holds the decoded value, and `formatPurchaseTime` takes it.
- **Rate date:** `zt.plainDate()`, which also reads other ISO 8601 forms, such as `20261130`. Each encodes as `YYYY-MM-DD`. A date in another calendar, or outside years 0001 to 9999, doesn't decode, since it couldn't encode as `YYYY-MM-DD`.
  - **It trims the text first,** as the other codecs do. Found by an independent review of #183's first pull request.
  - **It's lenient.** A date and time, with or without an offset, decodes to its date, as `zt.plainDate()` reads it. A time in UTC, ending `Z`, doesn't decode, since `Temporal` reads it as an instant.
  - **A stored rate date that isn't a date reads as invalid,** keeping its text, since #183's second pull request read the store through it. Before, the store read any text as the date.
- **Website:** as `parseWebsiteLink` reads the trimmed text, adding `https://` when no scheme is written. It encodes to the text, not the URL's `href`, a choice #183 left to its first pull request.
  - **Reason:** a receipt that prints `daenzoal29.com` shows it that way, and the restaurant dialog shows the text it's given. Encoding the `href` would store `https://daenzoal29.com/` on the first write, and change what every peer sees.
  - **So the value keeps both,** the text and its `ReadonlyURL`, and its output check ties the URL to the text. That keeps `decode(encode(x))` equal to `x`.
- **Phone:** branded, trimmed text with at least one digit. `phoneLink` dials the digits and `+` signs it keeps, so a line with no digit, such as `n/a`, would dial an empty `tel:`. It's the one value that refuses text the app linked before. Not taken: a structured value holding the dial string, which `phoneLink` derives.
- **Amounts are signed, and a rate is above 0.** The seed's `amount` accepts any finite number, and `numberOrZeroSchema` reads any finite number, with minus zero as 0. The seed and `math.ts` both require a rate above 0. Text is read as `Number` reads it, except that blank text, which `Number` reads as 0, holds no number.

## Functions that make a schema

- **Asked for by the owner** on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4756254173)): "this function reads as if it is the schema; yet it is a function that creates a schema. find a better name for it." The owner also asked to rename `parsedField.ts` to `parsedFieldGeneric.ts`, and to "consider documenting how generic schemas are created and their naming convention".
- **`<name>GenericSchema`, and nouns for the rest,** as the owner decided ([feedback](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7315837135)). A first answer, `create<Name>Schema` for every function that returns a schema, was dropped: zod names its own schema-making functions as nouns, such as `z.array(item)`.
- **No consensus to follow,** as researched for #202:
  - zod's [library authors](https://zod.dev/library-authors) page and valibot's [naming convention](https://valibot.dev/guides/naming-convention) name no rule for a function that takes a schema. Valibot's guide covers only a schema and its types: the same name, or `Schema`, `Input` and `Output` suffixes.
  - Libraries call such functions combinators, and name them as nouns: `z.array(item)`, valibot's `v.array(item)`.
  - Community answers split even on plain schemas: `fooSchema`, `FooSchema` or `$Foo` ([zod discussion #929](https://github.com/colinhacks/zod/discussions/929), [a poll by shadcn](https://x.com/shadcn/status/1640597445301108736)).
  - **A name to know:** valibot's `GenericSchema` is a type meaning "any schema", not a function. This repository doesn't use valibot.
- **`T extends z.ZodType`, with the function's return type inferred,** as zod's library-authors page shows, and as `parsedFieldGenericSchema` already did. Typing the parameter as the base type, `$ZodType<T>`, instead "loses type information", the page says, since the function then returns that base type.
  - **The rule names the function's own return type** since the owner asked to reword it on #202 ([feedback](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7316218530)). "Let TypeScript infer what it returns" read as banning any written type, such as a transform's result. Not chosen: its advice to constrain with the core `$ZodType`, which lets a library accept zod mini's schemas too. This app uses only zod classic.
- **A generic schema's result type is written by hand,** as the owner decided on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7316765626)). It's the one exception to _a schema owns its type_.
  - **It can't drift,** which is the reason for that rule. It's the transform's declared return type, so the compiler checks every value the transform returns against it.
  - **The alternatives, each compiled for #202** with a PR 2-style consumer. It had a store schema, one component that shows any parsed field, and a read of `value` on an `empty` field.
    - **Derived from the schema** with `z.output<ReturnType<typeof parsedFieldGenericSchema<S>>>`: the component couldn't infer the value's type, so each use needed the schema's type written out. Reading `value` on an `empty` field compiled, since TypeScript pads each object a function returns with the others' properties.
    - **No exported type:** the component had to write the three kinds out by hand, and the `empty` read compiled.
    - **Derived from an output schema** built from the codec: the transform and the component didn't compile. zod can't resolve that schema's output type for a codec not yet known.

## Readonly by default

- **Asked for** on [#69](https://github.com/DetweilerRyan/split/issues/69): make immutability the default, sweep the code to it, and lint new code. Readonly types let TypeScript catch an accidental change to shared state, such as a snapshot's `items` or a prop's array, and tell a reader which values a function may change without reading its body.
- **Decided by the owner** in the session on 2026-11-24, [recorded on #69](https://github.com/DetweilerRyan/split/issues/69#issuecomment-7122175408): "Yes, all recommendations", which settled the issue's seven questions:
  1. types only (`readonly`, `Readonly<>`), plus `as const` on literal constants;
  2. readonly checked level by level, not deeply;
  3. local working arrays allowed inside a function;
  4. exemptions, such as Yjs and library types, as per-line disables with a reason;
  5. zod schemas get `.readonly()`, so `z.infer` is readonly;
  6. all of `app/`, `src/`, `scripts/` and `e2e/`, tests included;
  7. one pull request that sweeps the code and turns the rule on.

  The same comment: "It's a local oxlint JS plugin rule, the same mechanism as #83's, with no new dependency. `oxlint-tsgolint` isn't approved."

- **Not taken:**
  - **`oxlint-tsgolint`'s type-aware `prefer-readonly-parameter-types` and `prefer-readonly`,** which check a parameter deeply, through imported types. Not approved; it's a new package, and `--type-aware` turns on other rules too. The issue's trial found 134 findings with `ignoreInferredTypes` and `treatMethodsAsReadonly`. **Reversed on [#132](https://github.com/DetweilerRyan/split/issues/132)** for `prefer-readonly-parameter-types`, once [#120](https://github.com/DetweilerRyan/split/issues/120) had made lint type-aware with tsrs; see below.
  - **`eslint-plugin-functional`'s `type-declaration-immutability`,** through `jsPlugins`. It doesn't load under TypeScript 7, whose JS compiler API `ts-api-utils` reads.
  - **TypeScript and review only,** which leaves readonly to whoever remembers it.
  - **Runtime freezing** with `Object.freeze`, beyond `as const` and what zod's `.readonly()` does.
  - **Building working arrays with `map`, `filter` and `toSorted` only,** with no exemption for a local variable.
  - **A config-level exemption,** such as an `ignorePatterns` list, and **a rollout one directory at a time.**
- **How the rule itself works,** checking syntax level by level, how it treats `Readonly<…>`, mapped types and local variables, and what it skips, is in [its sidecar](../../scripts/lint/readonly.meta.md), which documents it apart from this repository. The owner asked for that on [#109](https://github.com/DetweilerRyan/split/pull/109#issuecomment-7139679143): "documents it's rules independenly of this project as if it where an external domain agnostic lint rule". Its design choices were made while writing it, under the owner's "pick the reversible default" for choices #69 left open.
- **zod's `.readonly()` also freezes the value it parses,** and JSON Schema marks a readonly schema `readOnly`. In the seed schema's JSON Schema, which the MCP tool `create_receipt_room` serves as its input, `readOnly` would tell a client the field is the server's and not to send it. So `immutable` in `src/domain/receipt/receiptSeed.ts` clears it with `.meta({ readOnly: undefined })`, and the schema the tool serves is unchanged; `receiptSeed.test.ts` checks both.
- **In-place `.sort` on a local working array stays.** The issue expected `participants.sort(...)` and `items.sort(...)` in the store to become `.toSorted`, but each sorts a local array the function has just built, which decision 3 allows. `toSorted` would also be the app's first ES2023 array method, which older browsers, such as Safari before 16, don't have.
- **Two checks, since [#132](https://github.com/DetweilerRyan/split/issues/132).** The owner chose "#69's options + allow libraries" and to keep `readonly/types`, [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149201686). `prefer-readonly-parameter-types` sees through imported types, but only for parameters. `readonly/types` sees every type a file writes, such as a type alias, an interface's members and a return type, but only the levels written there. Neither replaces the other. Its hits, the `allow` list's reasons and the disables are in [the principles' sidecar](code-design-principles.meta.md#readonly-parameters).
- **`ReadonlyURL`, and `URL` off the `allow` list,** from [#183's mechanism](https://github.com/DetweilerRyan/split/issues/183#the-mechanism): a `URL` is mutable, so a function given one could change its caller's. `ReadonlyURL` keeps only its reading members, so a real `URL` is held but can't be changed through it. When `URL` came off the list, two end-to-end helpers that took a `URL` took a `ReadonlyURL` instead. The MCP transport takes a mutable `URL`, so it gets a copy.
- **The sweep, on [#69](https://github.com/DetweilerRyan/split/issues/69):** 487 findings when the rule was turned on. The mutable types that remain are each disabled on their line, with a reason: oxCrap's walks, which fill one list or set in place so deeply nested code keeps one stack frame per level, and a function's complexity, which `countRecursion` adds to through `parents`; oxCrap's cache of imported modules; and the provider cache and Liveblocks client on `globalThis`, which `src/sync/yjsProvider.ts` sets and its test deletes.

## Indexed reads and `!`

- **Asked for** on [#119](https://github.com/DetweilerRyan/split/issues/119), under _honest types_ in the [code design principles](code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen): without `noUncheckedIndexedAccess`, `items[i]` is typed as a value even when `i` is past the end, so the type claims a value that may not be there.
- **Decided by the owner** in the session on 2026-11-24, [recorded on #119](https://github.com/DetweilerRyan/split/issues/119): "Yes, same PR". `typescript/no-non-null-assertion` was turned on outside tests in the same sweep, so the new errors couldn't be silenced with `!`. Tests are exempt, as from `max-nested-callbacks`, but the issue's "don't add `!`" holds for indexed reads in them too.
- **No casts either,** because [#117](https://github.com/DetweilerRyan/split/issues/117) bans `as` casts in the same round of work.
- **The sweep:** 114 errors in 30 files when the flag was turned on, counted on `main` at `485386e`; the issue's count of 99 in 26 files was from `4cd7cce`. Most became iteration, destructuring with a check, or `?.` in a test's assertion. Two kept a check for a case that can't happen through `computeReceiptMath`, a participant with no totals in `ParticipantCards` and the export text, because `perPerson` is a record keyed by id; `buildExportText` split its per-person lines into `personLines`, as its `@crap-allow` comment asked once it gained a branch, and lost that comment.
- **`satisfies` for `PRESETS`:** the annotation `Readonly<Record<string, ReceiptSeed>>` widened its keys to every string, so the tests' `PRESETS.plitvice` read as possibly missing. `satisfies` checks each seed against the same type and keeps the keys.
- **Vitest's `assert` in tests:** it narrows the type, as `expect(value).toBeDefined()` doesn't, and fails the test with its message when the value is missing.

## Checked, not asserted

- **Asked for** on [#117](https://github.com/DetweilerRyan/split/issues/117): a type assertion claims a type without checking it, so it's the main way around _honest types_' "parse input where it enters". The owner chose "Everywhere outside tests", [recorded on #117](https://github.com/DetweilerRyan/split/issues/117), including `scripts/oxcrap/`, whose AST narrowing becomes checks, keeping oxCrap's mutation score at its threshold.
- **Tests are exempt,** where a cast builds a fake. The end-to-end tests' and oxCrap's feature contract's screenplays count as tests: each reads its actor's notes back through one cast, the same in both.
- **oxCrap parses its AST fields rather than narrowing each node kind to oxc-parser's own types.** Those are interfaces, which TypeScript won't assign to `AstNode`'s index signature, so each walk would need a cast back. A parser that throws on a field oxc-parser always fills adds no branch to its caller, so no function's complexity rises and no mutant is left that only a malformed AST could kill.
- **What the sweep changed:** 95 assertions outside tests when the rule was turned on, counted on #117. A string name in an import or export, as in `export { T as 'a-b' }`, now names no table or function, where before it was read as `undefined`. A parse error in a coverage report now gives its error's name before its message. `decodeSeed` in `src/sync/seedCodec.ts` parses the whole seed with `receiptSeedSchema`, where it had checked only that `items` was an array, so a seed missing a field, such as `roster`, is now refused as no seed. The owner chose "Parse the whole seed" on [#128](https://github.com/DetweilerRyan/split/pull/128), accepting that.
- **A library's type argument is a claim,** as [#183's survey](https://github.com/DetweilerRyan/split/issues/183#what-the-survey-found) found of `useParams<…>` and `getMap<…>`. Neither checks the type it's given. #183's fifth pull request typed both by what they can hold, and checks each value where it's read.
- **Equivalent mutants:** the owner chose "Prove it in the type, else disable" on #128. Where a library's own type allows a value it never gives, as Ajv's `validate.errors` allows null after a failed validation, the fallback stays, with a Stryker disable saying why.

## The document's scope

- **Not taken:** a broader `code-conventions.md`, considered on #43. Its "Read when" would match almost every task, and it would collect unrelated rules.

## Optional properties

- **Moved here from components,** since it's about every optional property, not only a component's (found in an independent review of #169).
- **`| undefined` on every optional property, never on a parameter.** TypeScript's setting applies to properties only ([exactOptionalPropertyTypes](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html)). DefinitelyTyped's lint rule "Forbids optional parameters from including an explicit `undefined` in their type; requires it in optional properties" ([redundant-undefined](https://github.com/microsoft/DefinitelyTyped-tools/blob/main/packages/eslint-plugin/src/rules/redundant-undefined.ts)).
  - **`?: T` where presence matters:** TkDodo says "The important part is to know the difference and be explicit about intent" ([Optional vs. undefined](https://tkdodo.eu/blog/optional-vs-undefined)).
