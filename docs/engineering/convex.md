# Convex

How SplitSmart uses Convex: its functions, tables, components and clients, and the tests and lint rules for them. What the functions in `convex/` do is in [that folder's README](../../convex/README.md).

## Convex's guides

Convex's own instructions for coding agents are [`node_modules/convex/AGENTS.md`](../../node_modules/convex/AGENTS.md). Follow them:

- **Before writing any Convex code, read [`what-to-use-when.md`](../../node_modules/convex/docs/what-to-use-when.md) first, then the relevant guide in [`node_modules/convex/docs/`](../../node_modules/convex/docs/index.md).** The guides are installed with `convex`, so they match its version. `index.md` lists every page.
- **For a component, read the README it ships,** at `node_modules/@convex-dev/<name>/README.md`.
- **Follow a guide over what you remember of Convex.** Its APIs, conventions and recommended components change between versions.
- **For a function or a table, follow [Best practices](../../node_modules/convex/docs/understanding/best-practices/best-practices.mdx) and [Other recommendations](../../node_modules/convex/docs/understanding/best-practices/other-recommendations.mdx).**
- **Where this repository does something another way than a guide, [this document's sidecar](convex.meta.md#departures-from-convexs-guides) lists it with its reason.** Add an entry there before departing from a guide.
- **Keep `aiFiles` off in [`convex.json`](../../convex.json),** so Convex's CLI writes no block of its own into `AGENTS.md`. This section takes its place.

## Running a backend

Convex's CLI runs Convex's own backend on this machine, with no account. It keeps the backend's data in `.convex/`, and writes its address to `.env.local`. Git ignores both.

- **`npm run convex` runs it until stopped,** at `http://127.0.0.1:3210`. It deploys `convex/` to it, and writes the generated code again, each time a file there changes.
- **`npm run convex:codegen` runs it once,** to write the generated code. Run it after adding, removing or renaming a file in `convex/`, or updating `convex` or a component, unless `npm run convex` is running.
- **Run one at a time, in one checkout at a time.** Convex's CLI keeps one local backend for a project, and `npm run convex` takes fixed ports. The end-to-end tests run it too, so stop `npm run convex` before them, as [End-to-end testing](testing/end-to-end-testing.md#how-the-conventions-apply) says.
- **Both unset `TZ`,** which the sandbox sets and the backend won't start with.
- **Sandbox setup fetches the backend,** so neither command downloads it: [`scripts/prepare-sandbox.sh`](../../scripts/prepare-sandbox.sh) runs it once.

## Calling a function from the app

- **Import `convex/_generated/` only from `app/`, relatively,** as [Code layout](code-layout.md#imports) says. `src/` takes what it needs of Convex as an interface, which a composition root fills.
- **Make one `ConvexReactClient` for a tab,** in the room's composition root, and give it to React with `ConvexProvider`.
- **In a component, use Convex's hooks,** as its [React guide](../../node_modules/convex/docs/client/react/overview.mdx) shows.
- **Read `NEXT_PUBLIC_CONVEX_URL` with `convexUrl` from [`src/env.ts`](../../src/env.ts),** in the browser and on the server, as [Types and schemas](types-and-schemas.md#the-environment) says of any setting.

## Lint

`npm run lint` runs Convex's recommended rules on `convex/`, from `@convex-dev/eslint-plugin`, at the levels the plugin gives them. Convex's [linting guide](../../node_modules/convex/docs/linting/overview.mdx) says what each rule wants.

- **Fix what a rule reports.** Disable one only on the line it flags, with a comment saying why the rule doesn't fit there, as for any rule.
- **After updating the plugin, bring the list in [`.oxlintrc.json`](../../.oxlintrc.json) in line with it.** A test in [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) fails while the two differ.

## Tests

- **Test a function with `convex-test`,** in a `*.test.ts` file beside it in `convex/`, as [Convex's guide to it](../../node_modules/convex/docs/testing/convex-test.mdx) shows. Its "Limitations" says what such a test can't show.
- **Tests in `convex/` run in Vitest's `convex` project,** in the `edge-runtime` environment that guide names. `npm test` runs it.

## Changing this document

The reasons for these rules, and where the repository departs from a Convex guide, are in [convex.meta.md](convex.meta.md). Read it only when changing or questioning a rule here.
