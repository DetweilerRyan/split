# Types and schemas: reasons and decisions

Why the rules in [types and schemas](types-and-schemas.md) are as they are, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

## Where a type lives

- **Decided by the owner** in review on [#42](https://github.com/DetweilerRyan/split/pull/42#discussion_r4649801912): "i'm not a big fan of making files just to hold types and/or their zod schemas. I prefer to leave types defined where their state is defined."
- **Reason:** a type beside the code that makes the value is read and changed together with it. A separate types file splits one change across two places.
- **Not taken:** a shared types folder, the layout the repository had at first.
- **Amended on [#94](https://github.com/DetweilerRyan/split/issues/94): domain types live in `src/domain/`,** and the sync layer that builds their state imports them. The issue's body, which the owner keeps, says: "Amend it to say domain types live in `src/domain/`, and the store builds them." It followed the owner's question in the session on 2026-11-24: "maybe store/ needs to be moved into domain??". `store/` mixed the receipt's rules with React, Yjs, the providers and browser storage, so it was split rather than moved, and the owner chose "Rename to src/sync/" for what remained, [recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375).
  - **Reason:** a type that states a business rule is read with that rule, not with the Yjs code that fills it in. In the store, a domain module had to import its input type from the sync layer.
  - **Why types still don't get files of their own:** the first decision's reason holds. A type is read and changed with the code beside it, and the amendment only changes which code that is for a domain type: its rules, not the store that builds it. A types-only file in `src/domain/` would split one change across two places, as the old types folder did.
  - **The room's snapshot type moved whole,** its sync fields included, though they describe the sync layer's state. The issue's table put it in the domain, and splitting it would change every component that takes a snapshot. Reopen it if the sync fields grow.
- **The seed schema's home was provisional, and the amendment settled it.** The owner chose a home beside the seed's compression "for now" in the session on 2026-11-21, [recorded on #43](https://github.com/DetweilerRyan/split/issues/43#issuecomment-7056479709). With the amendment, the schema and its validation moved into the domain beside the receipt, and room ids into a domain module of their own. Compression, room links, and writing a seed into a Yjs document stayed in the sync layer.

- **Amended on [#134](https://github.com/DetweilerRyan/split/pull/134): a generic type helper goes in `src/utils/`,** one per file. A deep-readonly helper had first been copied into three property tests, since this rule bans a file of only types. The owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/134#discussion_r4690469589): "i'm thinking that frozen should be moved into a shared type utilty".
  - **Reason:** the first decision's reason is that a type is read and changed with the code that makes its value. A generic helper, such as a deep-readonly type, describes no value of the app's and has no rules to sit beside, so it has no such code. Copies would drift instead. It's a type-level counterpart of a `src/utils/` function, and [code layout](code-layout.md)'s rule for that folder, a helper that knows nothing about receipts, money or rooms, fits it.
  - **Still not taken:** a shared folder for the app's own types, or a file holding a domain type away from its rules.
  - **In `src/utils/types/`,** as the owner asked in the session on 2026-11-25, [recorded on #152](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7174213647): "since we're in here let's go ahead and make a utils/types folder too", beside the `src/utils/schemas/` the owner asked for in the same review. It holds only generic type helpers, which describe no value of the app's. So the first decision's reason against a types folder, a type kept away from the code that makes its value, doesn't reach it.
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

## Values with rules

- **Asked for by the owner** in a Claude Code session on 2026-11-30. They had noticed a component parsing the purchase date. They said: "i'd prefer that all state be fully parsed validated and typed (to prove the validation) as early as possible preferably and by default using zod." Filed as [#183](https://github.com/DetweilerRyan/split/issues/183#the-rule), whose rule this section follows.
- **Reason:** the issue's survey found that schemas mostly stopped at "a string", so values were parsed again later, by different rules.
  - The purchase time was parsed at render by two components.
  - The website was trimmed in three places.
  - The currency was normalised in five places, by three rules, and an invalid code silently became USD.
  - The rate had four rules: positive in the seed, re-checked in hydration, any number in the store, and above 0 in the receipt's math.
- **`Temporal`, never `Date`,** from the issue's mechanism. The purchase time is a wall-clock time with no time zone, as a receipt shows it, and the rate date is a date alone. `Temporal` has a type for each, `PlainDateTime` and `PlainDate`, where a `Date` is always an instant.
  - **Lint refuses `Date`** as a value, through `globalThis`, `window` or `self`, and as a type. A library that hands over a `Date` gets a line-level exception.
  - **`performance.now()` measures elapsed time,** as the issue's first pull request chose. It's monotonic, so a clock change can't make a wait negative.
- **A formatting function takes the locale and time zone as parameters,** with no default. The [code design principles' sidecar](code-design-principles.meta.md#the-default-locale-and-time-zone-300) has the reasons.
  - **A purchase time has no zone.** Its format names `'UTC'` only so it never reads the runtime's default, which native `Temporal` can refuse.
  - **`Locale` and `TimeZone` are brands,** the owner's decision in review round 1 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7567804521)). The root parses them, so a format is never given a tag or a zone `Intl` would refuse.
  - **A locale must be written as `Intl.getCanonicalLocales` writes it,** so `en-us` is refused, and a value parses to itself.
  - **A zone must be written as `Temporal` writes it.** Temporal also reads a zone out of a date-time string, as `00Z` gives UTC, and Intl refuses those. The property test found `00Z`.
- **Widened from ids,** whose brands (below) already applied "parse once where it enters". The ids' heading stays, as a subsection, so links to its anchor still work.
- **A free-text field that doesn't decode keeps its raw text, and an enum-like field falls back.** The owner decided this on 2026-11-30, [recorded on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530). A fallback such as `''` hides what the receipt or a peer wrote, so nobody can see or fix it. As Ink & Switch's Cambria warns, "old code can delete data it isn't aware of", as the decision cites. An enum-like value that isn't on the list, such as an unknown currency code, is nothing a person can act on. The receipt's math needs a value.
- **Amounts keep their text, and totals count one that doesn't decode as 0.** The owner chose this for #183's second pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7318696090)): "Tips, bank, items" and "Count it as 0, marked". Decision 1 had named amounts among the free-text fields. A first version had them fall back to 0, and an independent review found it.
  - **The rate stays `null`** when it's missing or doesn't decode, since a refresh replaces it.
  - **A display currency that doesn't decode reads as none,** since it's enum-like. Before, one such as `dollars` converted to USD.
- **A seed holding a value that doesn't decode is refused.** The owner chose "Refuse the seed" for #183's fourth pull request ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7326326592)). It covers the website, phone, purchase time and rate date.
  - **Why:** the error names the field and the form it expects, so an agent calling the MCP tool can correct the seed.
  - **Not chosen:** keeping the text, which the room would show marked, as decision 1 does for a stored value; and dropping the field.
  - **Unchanged:** a blank value still means not printed. Amounts must be numbers, and currencies ISO 4217 codes, as before.
  - **The website's description no longer offers an email,** since the schema refuses one.
  - **Where a refused seed goes,** as the owner chose after the independent reviews ([decisions](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7327151099)):
    - **An old room link doesn't open,** and says why, as an ingest link does. Before, it opened the room without the seed.
    - **The import dialog's alert names each refused field,** so the person can correct the text.
    - **A seed left in `sessionStorage` by the old version is refused too.** Only a seed in flight during the deploy can be one, and opening its link again explains it.
- **`{ kind: 'empty' }` beside `valid` and `invalid`:** the issue's first pull request proposed it, and the owner confirmed it on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7315562760)): "go with option A". A blank field is neither valid nor invalid; it had read as `''`, and the UI showed nothing. Folding it into `invalid` with `raw: ''` would hide a third state inside one kind, which _honest types_ rules out.
- **The generic schema that reads a field in three ways is a transform, not `.catch()`.** zod 4.6.7's catch callback gets the raw input, so `.catch` could keep it. A transform reads all three cases in one function, a blank value first, rather than splitting them between a codec and its catch.
- **A stored value that isn't text keeps its content as its raw text.** An object, an array or a boolean reads as its JSON, and anything else as `String` gives it.
  - **Why:** it had read as `''`, hiding what a peer stored until someone wrote over it. The owner's decision of 2026-11-30, above, is that a peer's value isn't hidden and then overwritten.
  - **Found by** an independent review.
  - **That generic schema only reads.** Its transform runs one way, so a write goes through the bare codec.
- **The never-parse-in-render rule lives in [React](react.md#code-design-principles),** which owns how a component handles values; this document points to it. [`render/no-parse`](../../scripts/lint/render.md) checks it.
- **What would reopen it:** a free-text field whose raw text the UI can't show. Or an enum-like field whose stored value a person needs to see.

### The environment

- **One schema in `src/env.ts`,** from #183's plan. Its survey found the Liveblocks key read in two places, and the signalling URLs never checked.
- **A malformed variable fails the build.** The owner chose "Fail the build" ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7331304415)).
  - **Why:** a typo in a deploy's settings stops the deploy, with the variable named, rather than shipping an app that can't sync.
  - **Not chosen:** falling back to the defaults with a console warning.
  - **Research,** as the decision cites: [t3-env](https://env.t3.gg/docs/nextjs) checks the environment in `next.config` the same way. It wasn't added, as no dependency was needed.
- **Literal `process.env.NAME` reads,** since Next inlines a `NEXT_PUBLIC_` value only there, [as its docs say](https://nextjs.org/docs/app/guides/environment-variables). A build with both set, checked when this was decided, inlined both values into the client chunk.
- **The key's form is `pk_` and at least one more character, with no space.** Liveblocks' own check, in `@liveblocks/core`, refuses a key that doesn't start `pk_`. A bare `pk_`, or a key with a space, can't be a real key, so the build refuses those too.
- **A signalling URL may be `ws://` only to this machine,** since the end-to-end tests run y-webrtc's local server at `ws://localhost`. A browser refuses `ws://` to any other host from an HTTPS page, so a build that allowed one couldn't sync. An independent review found this.
- **The provider's rate must be a JSON number,** as before. The rate's codec also reads text, such as `'0x10'` as 16, which no provider sends, as an independent review found.
- **It lives at `src/`'s root, as `src/env.ts`,** where t3-env's convention puts it. The owner chose it over `src/sync/`, a new `src/config/` layer and `src/utils/` ([decision](https://github.com/DetweilerRyan/split/pull/221#issuecomment-7334178620)). Settings aren't sync's concern, and `src/utils/` holds only helpers that know nothing about the app.

- **`publicEnv` and `serverEnv()`,** the owner's answer on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050) to "should the env split be publicEnv, and secretEnv?": "yes, publicEnv and serverEnv()". A `SPLIT_ENV` variable naming the deployment was recommended against, and the owner accepted that.
  - **A function, checked when called:** `next build` runs without the secret key, and the browser loads `env.ts`. A missing key gives the MCP tool an error, not a failed build or page.
  - **The secret key's form is `sk_` and at least one more character, with no space,** matching the public key's check.
  - **It reads `NEXT_PUBLIC_LIVEBLOCKS_BASE_URL` too,** so the server reaches the same Liveblocks server the browser does.
  - **A Vercel production or preview build checks it too.** The reasons are in [deployment.meta.md](deployment.meta.md).
- **The MCP server's address,** from the owner's decision on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7540640628): the home page shows it, built from Vercel's `VERCEL_PROJECT_PRODUCTION_URL`, with no `window` read.
  - **Vercel's variable:** a host with no protocol, set on production and preview builds to production's domain ([Vercel's system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)). So a preview shows production's address. Unset, in local and CI builds, the address is `http://localhost:3000/api/mcp`.
  - **Its own parser,** apart from the server's settings, which need the Liveblocks secret. `next build` runs without the secret in CI and locally.
  - **Read in the home page, through `src/env.ts`.** The home page is a server component, so the parser and zod run only at build time, and the page stays static.
    - **Superseded: built in through `next.config.ts`'s `env`,** the owner's choice on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7541252362). The entry imports check then let a route file import only Next, React, a stylesheet or a checked module, and refused zod. That needed an exception to the rule that only `src/env.ts` reads the environment, and Next marks `env` as legacy. Once the check read Next's module graph, both went, as #283 planned.
    - **Checked in a build on 2026-12-09:** without `VERCEL_PROJECT_PRODUCTION_URL` the home page shows `http://localhost:3000/api/mcp`, and with it `https://<host>/api/mcp`. The host isn't in the browser's chunks.
  - **A deploy without the host fails its build.** Why is in [deployment.meta.md](deployment.meta.md#the-environments-variables).
  - **Not taken:** adding `src/env.ts` to the check's allow-list, which would also need zod allowed; and reading `VERCEL_PROJECT_PRODUCTION_URL` in the page, outside `src/env.ts`.
- **Pure parsers that roots call with `process.env`,** the owner's third decision on [#299](https://github.com/DetweilerRyan/split/issues/299#issuecomment-7559790431). It replaced the rule that `src/env.ts` reads every variable itself, and nowhere else reads one.
  - **Why:** only a composition root names a global, as [the code design principles' sidecar](code-design-principles.meta.md#only-a-composition-root-names-a-global-299) records, and `process` is one.
  - **It still parses where the value enters.** The value enters at the root, which parses it through `src/env.ts`'s schemas before anything below sees it.
  - **A browser root names each `NEXT_PUBLIC_` variable in full,** since Next inlines only that form, as above. Next wouldn't inline a value from the whole `process.env` passed on.
  - **Any bundled root does too, the server's included,** the owner's decision in [review round 1 of #312](https://github.com/DetweilerRyan/split/pull/312#issuecomment-7564605708).
    - **Why:** Next inlines `process.env.NEXT_PUBLIC_*` into server bundles too (`node_modules/next/dist/docs/01-app/02-guides/environment-variables.md`). A route that passed the whole `process.env` read the base URL at run time, while the browser had the build-time value. Then the two could reach different Liveblocks servers, against the server settings' promise to reach the browser's.
    - **Checked in a build on 2026-12-09:** with the whole `process.env` passed, no server chunk held the build-time URL. Naming both variables in full put it back in the routes' chunks.
    - **`next.config.ts` is the exception:** Next runs it without bundling it, so nothing inlines there, and it passes the whole `process.env`.
  - **A server variable is still parsed when first needed:** the route passes a function, so `next build` still runs without secrets.
- **Taking `Temporal.Now` and `performance.now()` from a root,** in [Values with rules](types-and-schemas.md#values-with-rules), is the same rule, from the same decision. The bullet had said to read the clock with `Temporal.Now`.
- **The document's scope,** set by the owner on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497948577): it "is about how to use typescript types and zod schemas". The deploy rule had gone here, and moved to `deployment.md`, with its principle in `error-handling.md`.

## Ids and the strings built from them

- **Branded ids:** asked for by the owner on [#37](https://github.com/DetweilerRyan/split/pull/37#discussion_r4649349619) ("can we use a branded type or a string template type via zod to better type the key?"). A brand stops a plain string, or a key built from an id, from being passed where an id is expected.
- **Which ids parse:** the owner chose, on [#40](https://github.com/DetweilerRyan/split/issues/40#issuecomment-7055361953), to accept only the forms the app has generated and to reject any other string. The patterns and that decision are documented in `src/domain/room/roomId.ts`.
- **Template literal keys:** from the same #37 question. A brand guards the id; a template literal type guards each key's shape, so `localStorage` and IndexedDB names can't be built from an unbranded string or with the wrong prefix.
- **Not taken:** `z.templateLiteral` schemas for the keys. The keys are built by the app, never parsed from input, so a type is enough.
- **Participant and item ids:** asked for by the owner in the session on 2026-11-24 ("i'm thinking we should brand participant ids"). Participant ids enter from the Yjs document, a seed's roster and the saved identity in `localStorage`, and item ids from the document and a seed, yet they were plain strings. The owner's choices, [recorded on #124](https://github.com/DetweilerRyan/split/issues/124#issuecomment-7152388153):
  - **"Only today's format":** a participant id is `p-` and one or more words of letters, marks and digits joined by `-`, the form the app mints. Ids from the older ASCII-only rule, such as `p-jos`, have that form. `p-` on its own, which that rule gave a name with no ASCII letter or digit, doesn't. Not taken: any string starting `p-`, which would keep `p-` and the collisions the newer rule ended.
  - **"Leave it out, and log it":** a participant, item or saved identity whose id doesn't parse is left out of what the app reads, a participant's claims with it, with a console warning naming it. The Yjs document and `localStorage` aren't changed, so a later fix can still read them. Not taken: leaving it out silently, as the seed decoder did with a bad field, which hides lost data; and keeping it, which needs the unbranded string past the entry point.
  - **"Yes, same PR":** item ids too, parsed at the same entry points. Item ids never had a format, since the app mints them from the time and a random part, and a seed may give any text up to 64 characters. So an item id is any non-empty string up to 64 characters. A seed's empty item id is still accepted and read as one built from its index, as before, so no seed valid before is refused, and the schema the MCP tool serves is unchanged.
  - **The parsing rule lives in the domain,** which is pure; the warnings are logged in the sync layer, the shell, as [core and shell](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks.
  - **What it drops:** a participant stored as `p-`, minted only for a name with no ASCII letter or digit under the older rule, or under any other id that isn't one, with its claims; an item whose stored id, or its key where the id isn't text, is longer than 64 characters or empty; and a saved identity that isn't a participant id, such as `p-`, which then reads as no saved identity.

## Codecs

- **zod codecs,** from [#183's mechanism](https://github.com/DetweilerRyan/split/issues/183#the-mechanism): one schema per value, `z.codec` in zod 4.6.7, decodes the stored or typed form and encodes it back. The same schema reads and writes Yjs, reads a form, and reads and writes a seed, so the rules can't drift apart.
- **The seed decodes once, where it enters.** Before, one check threw an error and another returned `null` for the same seed, and writing a seed into the room checked its currency and rate again. A missing item id's default is in the schema, so a decoded seed's ids are never empty.
- **zod-temporal 2.2.1,** approved by the owner on 2026-11-30, as [#183's approved dependencies](https://github.com/DetweilerRyan/split/issues/183#approved-dependencies) record: "i also approve adding zod-temporal." The purchase time's codec is a plain `z.codec`, since it ignores what follows the minutes, as the app always has. No `zt` codec does that.
- **Strings at every edge,** from the issue's mechanism and risks:
  - Yjs rejects `Temporal` objects.
  - **The server runs Node 26,** pinned in `package.json`'s `engines` as the owner decided ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)). Code the MCP route loads can then use zod-temporal, which reads the global `Temporal` when it loads, with no polyfill on the server.
  - `structuredClone`, and so IndexedDB, throws `DataCloneError` on a native `Temporal` object or a `URL`, as checked in Node 26. A polyfilled `Temporal` object clones to `{}`, silently losing the value.
  - React's props from a server component to a client one turn a `Temporal` object into a string, with only a development warning.
- **An output schema accepts only values that decode back to themselves:** #183's reading of the round trip that [property testing](testing/property-testing.md#when-to-write-one) names. Encode then refuses a value its text would lose, such as a purchase time's seconds, rather than dropping it silently.
- **A plain branded schema still counts as a codec** where the stored form is the domain type, as for ids. Wrapping it in an identity `z.codec` would add code that does nothing.

### The first codecs, on #183

Each decodes what the app accepted before it, so no stored value that read before is refused for a new reason, except as noted.

- **Currency code:** three ASCII letters, in any case, naming a current or historic ISO 4217 code. It's upper case once decoded.
  - **It accepted any three letters at first,** since `Intl.NumberFormat` takes every well-formed code ([ECMA-402 §6.3](https://tc39.es/ecma402/#sec-currency-codes)). The owner decided on #200 to accept only the codes the app lists ([decision](https://github.com/DetweilerRyan/split/issues/200#issuecomment-7520660018)). A stored code it doesn't list now falls back, as an enum-like field does.
  - **The list is the app's own, not the runtime's,** as the owner decided on #257 ([decision](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7521863177)): "Fixed ISO 4217 list".
    - **Why:** `Intl.supportedValuesOf('currency')` is implementation-defined ([ECMA-402 §6.4](https://tc39.es/ecma402/#sec-availablecanonicalcurrencies)). Firefox and Safari list ICU's whole table, about 306 codes with historic ones and funds. Chrome and Node list about 160 current ones. With the runtime's list, a Safari peer could choose DEM, and a Chrome peer would read USD and could write a USD rate into the room.
    - **What it holds:** see [what `scripts/iso4217/` writes](../../scripts/iso4217/README.md#what-it-writes). It never drops a code, since a room keeps a code after SIX withdraws it: BGN moved to List Three on 2026-01-01.
    - **It's a JSON file, `iso4217.json`, not a TypeScript module,** as the owner chose on #257 ([comment](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7525169022)): "i'd prefer that it be a json file".
      - **Why it helped the CRAP score:** oxCrap doesn't follow a JSON import. As a module, the list was a table to oxCrap, and its membership test counted one branch per code: CRAP 309.
      - **That isn't the move [code-design-principles](code-design-principles.md) rules out:** turning conditions into a table to pass a CRAP limit. The codes were never conditions; they're SIX's data. The owner holds that a membership test against a list of data isn't branching, in the same comment. On [#263](https://github.com/DetweilerRyan/split/issues/263) the owner chose that oxCrap count one as a single branch, whatever the list's size, so the JSON file's 1-point gain no longer matters for the limit. That document's "a membership test … is a branch" now means one branch.
    - **A valid code is branded wherever one is meant,** as the owner asked in the same comment: "a valid currency code should be a branded type". Only decoding makes one, as [Codecs](types-and-schemas.md#codecs) says.
      - **The code lists and the region table are decoded once, when their module loads,** so they give branded codes without a cast. A code in them that didn't decode would throw at import, which every test that loads the module would show.
      - **The validity check returns a `boolean`,** not a type guard: it's the check the codec decodes with. A guard would mark a plain string, even a lower-case `eur`, as checked without branding it.
    - **A code the runtime doesn't know still formats,** as its ISO code: ECMA-402 §6.3 and §16.5.1 say so, and Chromium 158 prints `SLE 1,234.50`.
    - **A currency's decimals come from ISO 4217 List One's minor units (`CcyMnrUnts`), recorded in `iso4217.json`, not from `Intl`,** as the owner decided on #258 ([decision](https://github.com/DetweilerRyan/split/issues/258#issuecomment-7526880502)).
      - **Why:** `Intl`'s answer comes from each runtime's CLDR data. Node 26.13.1 gave RSD 2 decimals and Chromium 158 gave 0, so peers could round and split one room differently, and so could the MCP route, which runs on Node. Both runtimes also gave 0 to 16 codes ISO gives 2 or 3, such as HUF, IDR, COP and IQD: CLDR's `digits`, which differ from ISO's ([UTS #35, Supplemental Currency Data](https://unicode.org/reports/tr35/tr35-numbers.html#Supplemental_Currency_Data)), as in `<info iso4217="HUF" digits="0" rounding="0" cashRounding="5"/>`.
      - **The cost the owner accepted:** rooms in those 16 codes now show and split to ISO's decimals, such as `HUF 1,234.50` where they showed `HUF 1,235`. Rooms store amounts as numbers in the currency's major unit, not in minor units, so no stored amount changes value: only rounding and display change.
      - **Formatting sets both the minimum and maximum fraction digits to the exponent,** so what an amount shows is what the split counts.
      - **List Three gives no minor units,** checked against SIX's list published 2026-01-01. So withdrawn codes take ISO's published historic numbers from [a reviewed table](../../scripts/iso4217/README.md#the-historic-table), as the owner decided on #273 ([decision](https://github.com/DetweilerRyan/split/pull/273#issuecomment-7528142598)): "a reviewed table".
        - **Order:** List One's number, then the table's, then the number the file gave the code before, so a code keeps its decimals when SIX moves it to List Three, then 2.
        - **Sources:** archived SIX `list_one.xml` and ISO `table_a1.xml`, the earliest from 2013-01, where an edition lists the code. Otherwise ISO's Table A.1 as BSI published it ([archived 2004-07-02](https://web.archive.org/web/20040702015452id_/http://www.bsi-global.com:80/Technical%2BInformation/Publications/_Publications/tig90x.doc)), which SAP's documentation also copied in 2009. OpenJDK's `CurrencyData.properties` agreed with ISO on every code both list, except ROL. Most codes withdrawn before 2001, such as BOP and ZRZ, are in no source, and get 2, as do CHC and GHP, withdrawn in 2004 and 2007.
        - **What changed:** ADP, BYR, ESP, ITL, LUF, MGF and TRL show 0 decimals, as both runtimes did. BEF, GRD, PTE and TPE show 0 where both runtimes showed 2. MRO, SLL, STD, TMM, ZMK and ZWD show 2, which ISO gives, where both runtimes showed 0.
        - **ROL and BYB get 2, each with a note in the table.** ISO's Table A.1 as BSI published it gives ROL 2, and OpenJDK gives 0. Only OpenJDK lists BYB, as 0, and no ISO source confirms it, so it gets the default 2.
        - **A first version gave every withdrawn code 2,** since List Three has none. Review found that wrong for 11 codes ISO gave 0. Not chosen: CLDR's numbers, which are wrong for MRO, SLL, STD, TMM, ZMK and ZWD, and would make the runtime's data the source again.
      - **A code List One gives only as `N.A.`,** such as XAU, XDR, XTS and XXX, gets 2, as both runtimes gave every one of them before. Not chosen: 0, which would show a seed's 0.5 ounces of gold as 1.
      - **A code whose List One entries give two numbers stops the generator,** since only a person can decide which the app uses. SIX's lists of 2026-09-17 have none.
    - **ICU lists 19 codes that aren't ISO 4217,** such as CNH, the offshore yuan, and old codes such as YUR. A room that stored one through Safari or Firefox's picker now reads it as USD.
    - **Not chosen:** the `currency-codes` package. It fails [Choosing and adding dependencies](dependencies.md)' maintenance check: one maintainer, and no release since 2.2.0 on 2024-10-23.
- **Purchase time:** as the app read it before, including a space for the `T` and ignoring what follows the minutes. A union of a `Temporal.PlainDate` and a `Temporal.PlainDateTime`, each with its `kind`, says which was written, where the old parser used a `Date` with a `hasTime` flag.
  - **A digit straight after the day or the minutes makes it invalid,** as the owner decided on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7301284873)): "go with your recommendations for both". The old parser read `2026-11-245` as 24 November, and `T19:455` as 19:45. An independent review found it.
  - **It encodes only a value in the ISO calendar, in a year from 0001 to 9999.** The rate date makes the same check, through one shared helper. It had checked the year but not the calendar.
  - **What that let through:** a Hebrew, ROC or Buddhist value encoded with a `[u-ca=…]` annotation, which decode then ignored or refused. ISO year 0 or 10500, held in such a calendar, encoded too. An independent review found it.
- **Rate date:** `zt.plainDate()`, which also reads other ISO 8601 forms, such as `20261130`. Each encodes as `YYYY-MM-DD`. A date in another calendar, or outside years 0001 to 9999, doesn't decode, since it couldn't encode as `YYYY-MM-DD`.
  - **It trims the text first,** as the other codecs do. Found by an independent review.
  - **It's lenient.** A date and time, with or without an offset, decodes to its date, as `zt.plainDate()` reads it. A time in UTC, ending `Z`, doesn't decode, since `Temporal` reads it as an instant.
  - **A stored rate date that isn't a date reads as invalid,** keeping its text. Before, the store read any text as the date.
- **Website:** as the app reads the trimmed text, adding `https://` when no scheme is written. It encodes to the text, not the URL's `href`.
  - **Reason:** a receipt that prints `daenzoal29.com` shows it that way, and the restaurant dialog shows the text it's given. Encoding the `href` would store `https://daenzoal29.com/` on the first write, and change what every peer sees.
  - **So the value keeps both,** the text and its read-only URL, and its output check ties the URL to the text. That keeps `decode(encode(x))` equal to `x`.
- **Phone:** branded, trimmed text with at least one digit. The phone link dials the digits and `+` signs it keeps, so a line with no digit, such as `n/a`, would dial an empty `tel:`. It's the one value that refuses text the app linked before. Not taken: a structured value holding the dial string, which the link derives.
- **Amounts are signed, and a rate is above 0.** The seed's `amount` accepts any finite number, and a stored amount reads as any finite number, with minus zero as 0. The seed and the receipt's math both require a rate above 0. Text is read as `Number` reads it, except that blank text, which `Number` reads as 0, holds no number.

## Functions that make a schema

- **Asked for by the owner** on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4756254173)): "this function reads as if it is the schema; yet it is a function that creates a schema. find a better name for it." The owner also asked to add `Generic` to its file's name, and to "consider documenting how generic schemas are created and their naming convention".
- **`<name>GenericSchema`, and nouns for the rest,** as the owner decided ([feedback](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7315837135)). A first answer, `create<Name>Schema` for every function that returns a schema, was dropped: zod names its own schema-making functions as nouns, such as `z.array(item)`.
- **No consensus to follow,** as researched for #202:
  - zod's [library authors](https://zod.dev/library-authors) page and valibot's [naming convention](https://valibot.dev/guides/naming-convention) name no rule for a function that takes a schema. Valibot's guide covers only a schema and its types: the same name, or `Schema`, `Input` and `Output` suffixes.
  - Libraries call such functions combinators, and name them as nouns: `z.array(item)`, valibot's `v.array(item)`.
  - Community answers split even on plain schemas: `fooSchema`, `FooSchema` or `$Foo` ([zod discussion #929](https://github.com/colinhacks/zod/discussions/929), [a poll by shadcn](https://x.com/shadcn/status/1640597445301108736)).
  - **A name to know:** valibot's `GenericSchema` is a type meaning "any schema", not a function. This repository doesn't use valibot.
- **`T extends z.ZodType`, with the function's return type inferred,** as zod's library-authors page shows. Typing the parameter as the base type, `$ZodType<T>`, instead "loses type information", the page says, since the function then returns that base type.
  - **The rule names the function's own return type** since the owner asked to reword it on #202 ([feedback](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7316218530)). "Let TypeScript infer what it returns" read as banning any written type, such as a transform's result. Not chosen: its advice to constrain with the core `$ZodType`, which lets a library accept zod mini's schemas too. This app uses only zod classic.
- **A generic schema's result type is written by hand,** as the owner decided on #202 ([decision](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7316765626)). It's the one exception to _a schema owns its type_.
  - **It can't drift,** which is the reason for that rule. It's the transform's declared return type, so the compiler checks every value the transform returns against it.
  - **The alternatives, each compiled** with a consumer like the app's: a store schema, one component that shows any parsed field, and a read of `value` on an `empty` field.
    - **Derived from the schema** with `z.output<ReturnType<typeof <name>GenericSchema<S>>>`: the component couldn't infer the value's type, so each use needed the schema's type written out. Reading `value` on an `empty` field compiled, since TypeScript pads each object a function returns with the others' properties.
    - **No exported type:** the component had to write the three kinds out by hand, and the `empty` read compiled.
    - **Derived from an output schema** built from the codec: the transform and the component didn't compile. zod can't resolve that schema's output type for a codec not yet known.

## Readonly by default

- **Asked for** on #69: make immutability the default, sweep the code to it, and lint new code. Readonly types let TypeScript catch an accidental change to shared state, such as a snapshot's items or a prop's array, and tell a reader which values a function may change without reading its body.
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
  - **`oxlint-tsgolint`'s type-aware `prefer-readonly-parameter-types` and `prefer-readonly`,** which check a parameter deeply, through imported types. Not approved; it's a new package, and `--type-aware` turns on other rules too. The issue's trial found 134 findings with `ignoreInferredTypes` and `treatMethodsAsReadonly`. **Reversed later** for `prefer-readonly-parameter-types`, once lint became type-aware with tsrs; see below.
  - **`eslint-plugin-functional`'s `type-declaration-immutability`,** through `jsPlugins`. It doesn't load under TypeScript 7, whose JS compiler API `ts-api-utils` reads.
  - **TypeScript and review only,** which leaves readonly to whoever remembers it.
  - **Runtime freezing** with `Object.freeze`, beyond `as const` and what zod's `.readonly()` does.
  - **Building working arrays with `map`, `filter` and `toSorted` only,** with no exemption for a local variable.
  - **A config-level exemption,** such as an `ignorePatterns` list, and **a rollout one directory at a time.**
- **How the rule itself works,** checking syntax level by level, how it treats `Readonly<…>`, mapped types and local variables, and what it skips, is in [its sidecar](../../scripts/lint/readonly.meta.md), which documents it apart from this repository. The owner asked for that on [#109](https://github.com/DetweilerRyan/split/pull/109#issuecomment-7139679143): "documents it's rules independenly of this project as if it where an external domain agnostic lint rule". Its design choices were made while writing it, under the owner's "pick the reversible default" for choices #69 left open.
- **zod's `.readonly()` also freezes the value it parses,** and JSON Schema marks a readonly schema `readOnly`. In the seed schema's JSON Schema, which the MCP tool serves as its input, `readOnly` would tell a client the field is the server's and not to send it. So the seed schema clears it with `.meta({ readOnly: undefined })`, and the schema the tool serves is unchanged.
- **In-place `.sort` on a local working array stays.** The issue expected the store's in-place sorts to become `.toSorted`, but each sorts a local array the function has just built, which decision 3 allows. `toSorted` would also be the app's first ES2023 array method, which older browsers, such as Safari before 16, don't have.
- **Two checks,** as the owner chose: "#69's options + allow libraries", keeping `readonly/types`, [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149201686). `prefer-readonly-parameter-types` sees through imported types, but only for parameters. `readonly/types` sees every type a file writes, such as a type alias, an interface's members and a return type, but only the levels written there. Neither replaces the other. The `allow` list's reasons are in [the principles' sidecar](code-design-principles.meta.md#readonly-parameters).
- **`ReadonlyURL`, and `URL` off the `allow` list,** from #183's mechanism: a `URL` is mutable, so a function given one could change its caller's. `ReadonlyURL` keeps only its reading members, so a real `URL` is held but can't be changed through it. A library that takes a mutable `URL` is given a copy.

## Indexed reads and `!`

- **Asked for** on #119, under _honest types_ in the [code design principles](code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen): without `noUncheckedIndexedAccess`, `items[i]` is typed as a value even when `i` is past the end, so the type claims a value that may not be there.
- **Decided by the owner** in the session on 2026-11-24, [recorded on #119](https://github.com/DetweilerRyan/split/issues/119): "Yes, same PR". `typescript/no-non-null-assertion` was turned on outside tests in the same sweep, so the new errors couldn't be silenced with `!`. Tests are exempt, as from `max-nested-callbacks`, but the issue's "don't add `!`" holds for indexed reads in them too.
- **No casts either,** because the same round of work banned `as` casts.
- **`satisfies` for a table with known keys:** the annotation `Readonly<Record<string, T>>` widened a table's keys to every string, so a test's read of a known key was possibly missing. `satisfies` checks each value against the same type and keeps the keys.
- **Vitest's `assert` in tests:** it narrows the type, as `expect(value).toBeDefined()` doesn't, and fails the test with its message when the value is missing.

## Checked, not asserted

- **Asked for** on #117: a type assertion claims a type without checking it, so it's the main way around _honest types_' "parse input where it enters". The owner chose "Everywhere outside tests", [recorded on #117](https://github.com/DetweilerRyan/split/issues/117), including oxCrap, whose AST narrowing became checks, keeping its mutation score at its threshold.
- **Tests are exempt,** where a cast builds a fake. A screenplay's test code counts as a test: each reads its actor's notes back through one cast.
- **oxCrap parses its AST fields rather than narrowing each node kind to oxc-parser's own types.** Those are interfaces, which TypeScript won't assign to oxCrap's node type's index signature, so each walk would need a cast back. A parser that throws on a field oxc-parser always fills adds no branch to its caller, so no function's complexity rises and no mutant is left that only a malformed AST could kill.
- **The whole seed is parsed, not only its items.** A check that had looked only at whether items was an array became a parse of the whole seed, so a seed missing a field, such as its roster, is refused as no seed. The owner chose "Parse the whole seed" on [#128](https://github.com/DetweilerRyan/split/pull/128), accepting that.
- **A library's type argument is a claim,** as #183's survey found of `useParams<…>` and `getMap<…>`. Neither checks the type it's given. The decision was to type each by what it can hold, and check each value where it's read.
- **Equivalent mutants:** the owner chose "Prove it in the type, else disable" on the same pull request. Where a library's own type allows a value it never gives, as Ajv's `validate.errors` allows null after a failed validation, the fallback stays, with a Stryker disable saying why.

## The document's scope

- **Not taken:** a broader `code-conventions.md`, considered on #43. Its "Read when" would match almost every task, and it would collect unrelated rules.

## Optional properties

- **Moved here from components,** since it's about every optional property, not only a component's (found in an independent review).
- **`| undefined` on every optional property, never on a parameter.** TypeScript's setting applies to properties only ([exactOptionalPropertyTypes](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html)). DefinitelyTyped's lint rule "Forbids optional parameters from including an explicit `undefined` in their type; requires it in optional properties" ([redundant-undefined](https://github.com/microsoft/DefinitelyTyped-tools/blob/main/packages/eslint-plugin/src/rules/redundant-undefined.ts)).
  - **`?: T` where presence matters:** TkDodo says "The important part is to know the difference and be explicit about intent" ([Optional vs. undefined](https://tkdodo.eu/blog/optional-vs-undefined)).
