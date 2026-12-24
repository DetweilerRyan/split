# Convex

How SplitSmart uses Convex: its functions, tables, components and clients, and the tests and lint rules for them. What the functions in `convex/` do is in [that folder's README](../../convex/README.md).

## Convex's guides

Convex's own instructions for coding agents are [`node_modules/convex/AGENTS.md`](../../node_modules/convex/AGENTS.md). Follow them:

- **Before writing any Convex code, read [`what-to-use-when.md`](../../node_modules/convex/docs/what-to-use-when.md) first, then the relevant guide in [`node_modules/convex/docs/`](../../node_modules/convex/docs/index.md).** The guides are installed with `convex`, so they match its version. `index.md` lists every page.
- **For a component, read the README it ships,** at `node_modules/@convex-dev/<name>/README.md`.
- **Follow a guide over what you remember of Convex.** Its APIs, conventions and recommended components change between versions.
- **Where this repository does something another way than a guide, the reason is in [this document's sidecar](convex.meta.md).** Add one there before departing from a guide.

## Functions and tables

Convex's [best practices](../../node_modules/convex/docs/understanding/best-practices/best-practices.mdx) apply as written. These are the repository's own rules on top:

- **Call a function through the generated `api`,** from `convex/_generated/api`.
  - Wrong: `makeFunctionReference('rooms:push')`, which names it as text and loses its types.
- **Refuse with a `ConvexError` whatever a caller must tell apart.** Convex hides every other error's text in production.
- **Commit `convex/_generated/`,** as Convex writes it.
  - Wrong: listing it in `.gitignore`, which leaves a fresh checkout unable to type-check.
- **Import `convex/_generated/` only from `app/`, relatively,** as [Code layout](code-layout.md#imports) says. `src/` takes what it needs of Convex as an interface, which a composition root fills.

## Running a backend

Convex's CLI runs Convex's own backend on this machine, with no account. It keeps the backend's data in `.convex/`, and writes its address to `.env.local`. Git ignores both.

- **`npm run convex` runs it until stopped,** at `http://127.0.0.1:3210`. It deploys `convex/` to it, and writes the generated code again, each time a file there changes.
- **`npm run convex:codegen` runs it once,** to write the generated code. Run it after adding, removing or renaming a file in `convex/`, or updating `convex` or a component, unless `npm run convex` is running.
- **Run one at a time.** Convex's CLI keeps one local backend for a project.
- **Both unset `TZ`,** which the sandbox sets and the backend won't start with.
- **Sandbox setup fetches the backend,** so neither command downloads it: [`scripts/prepare-sandbox.sh`](../../scripts/prepare-sandbox.sh) runs it once.

## Lint

`npm run lint` runs Convex's recommended rules on `convex/`, from [`@convex-dev/eslint-plugin`](../../node_modules/convex/docs/linting/oxlint.mdx), at the levels the plugin gives them. Convex's [linting guide](../../node_modules/convex/docs/linting/overview.mdx) says what each rule wants.

- **Fix what a rule reports.** Disable one only on the line it flags, with a comment saying why the rule doesn't fit there, as for any rule.
- **Keep the list in [`.oxlintrc.json`](../../.oxlintrc.json) the plugin's recommended list.** After updating the plugin, compare the two, since oxlint's JSON config can't read the list from the plugin.

## Tests

- **Test a function with [`convex-test`](../../node_modules/convex/docs/testing/convex-test.mdx),** in a `*.test.ts` file beside it in `convex/`, as that guide shows: `convexTest(schema)`, then call the function through `api`.
- **Tests in `convex/` run in Vitest's `convex` project,** in the `edge-runtime` environment that guide names. `npm test` runs it.
- **`convex-test` is a mock.** It runs no real backend, so a passing test doesn't show that a function deploys.

## Changing this document

The reasons for these rules, and where the repository departs from a Convex guide, are in [convex.meta.md](convex.meta.md). Read it only when changing or questioning a rule here.
