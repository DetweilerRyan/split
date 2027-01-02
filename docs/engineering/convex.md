# Convex

How SplitSmart writes code for Convex, which runs [the data service](../../convex/README.md): its functions, tables and components, and the tests and lint rules for them. What the data service does for the app is in [that folder's README](../../convex/README.md).

## Convex's guides

Convex's own instructions for coding agents are [`node_modules/convex/AGENTS.md`](../../node_modules/convex/AGENTS.md). Follow them:

- **Before writing any Convex code, read [`what-to-use-when.md`](../../node_modules/convex/docs/what-to-use-when.md) first, then the relevant guide in [`node_modules/convex/docs/`](../../node_modules/convex/docs/index.md).** The guides are installed with `convex`, so they match its version. `index.md` lists every page.
- **For a component, read the README it ships,** at `node_modules/@convex-dev/<name>/README.md`.
- **Follow a guide over what you remember of Convex.** Its APIs, conventions and recommended components change between versions.
- **Where a guide and the installed package's types differ, follow the types,** in `node_modules/convex/` or `node_modules/@convex-dev/<name>/`. They are what this version does.
- **For a function or a table, follow [Best practices](../../node_modules/convex/docs/understanding/best-practices/best-practices.mdx) and [Other recommendations](../../node_modules/convex/docs/understanding/best-practices/other-recommendations.mdx).**

## Where this repository does it another way

Do each of these, where a guide says otherwise:

- **Run Convex's CLI with `CONVEX_AGENT_MODE=anonymous` set and `TZ` unset,** as the npm scripts [below](#running-the-data-service-on-this-machine), sandbox setup and [the end-to-end tests' command](../../test-environment/convexBackend.ts) do. In a terminal, use those scripts, never a bare `npx convex dev`.
- **Keep the lint rules listed in [`.oxlintrc.json`](../../.oxlintrc.json),** not in an `oxlint.config.ts`.
- **Keep [`convex/tsconfig.json`](../../convex/tsconfig.json) extending the repository's.**
- **Keep `aiFiles` off in [`convex.json`](../../convex.json),** so Convex's CLI writes no block of its own into `AGENTS.md`. "Convex's guides" above takes its place.
- **Before departing from a guide in another way, add the instruction here and its reason to [the sidecar](convex.meta.md).**

## Where its name goes

- **Call it the data service outside `convex/`, its settings, the code that calls it and this document,** as [Naming](naming.md#a-services-name) says.

## Writing a function

- **Before writing something by hand, check whether a Convex component does it,** in [`what-to-use-when.md`](../../node_modules/convex/docs/what-to-use-when.md). If one does, propose it to the owner, as [Choosing and adding dependencies](dependencies.md) says, before writing your own. Wrong: a table and three functions of our own for who's in a room, which `@convex-dev/presence` provides.
- **Give every function a `returns` validator beside its `args`.** Nothing checks it: Convex's lint plugin has a rule for `args` only.
- **State only a value's wire type with `v`, and check a value of the app's with its zod schema from `src/domain/`.** A `v` validator can't hold a length, a pattern or any other rule. Write no rule for the value in `convex/`. Wrong: `if (userId.length > 300)` in a function, beside a schema in the domain that says what a user id is.
- **Pass a component's own value on as it came,** such as a key or a token its client makes. Say whose it is where it arrives. Give it no rule but a limit on its size, where the component sets none: its form is the component's to change.
- **Throw a `ConvexError` with a code for a refusal the app reads, and a plain `Error` for anything else,** such as an argument the app never sends. Word the `Error` as [Error handling](error-handling.md#what-its-message-says) says, for someone reading the log: in production Convex shows a caller none of it.
- **Keep what a function decides, beyond a check of its arguments, in plain TypeScript under [`convex/model/`](../../convex/model/), and its `query` or `mutation` short,** as Best practices says under "Use helper functions to write shared code".
- **Import nothing from the app, its UI, `src/services/` or `src/sync/` in `convex/`.** [Dependency direction](dependency-direction.md#the-rules) has the rule. `src/domain/` and `src/utils/` are allowed.

## Calling a function from the app

- **Import `convex/_generated/` only from `app/`, relatively,** as [Code layout](code-layout.md#imports) says. `src/` takes what it needs of the data service as an interface, which a composition root fills.
- **Read `NEXT_PUBLIC_CONVEX_URL` with `dataServiceUrl` from [`src/env.ts`](../../src/env.ts),** in the browser and on the server, as [Types and schemas](types-and-schemas.md#the-environment) says of any setting.

Where Convex's [React](../../node_modules/convex/docs/client/react/overview.mdx) and Next.js guides say otherwise, do each of these:

- **Import `convex/react`, and a component such as `@convex-dev/presence`, only in a composition root, a test, or `convex/` for a component.** `npm run lint` refuses them in every other file, and in a test in `src/domain/` or `src/services/`.
  - Wrong: a hook below a root that imports `useQuery` from `convex/react`.
  - Wrong: a component below a root that imports `usePresence` from `@convex-dev/presence/react`.
  - Wrong: a module beside a root that imports only a type from `convex/react`, for a client the root passes it.
- **Below a root, take what you need in your own terms, and let the root pass it in,** as [Composition roots](composition-roots.md) says. The guide has any component call a hook.
- **Make one `ConvexReactClient` for a tab, in the room's composition root, kept on `globalThis`,** and give it to React with `ConvexProvider`. The guide makes it at a module's top level.
- **For what isn't a component, such as the room's sync, use the client's `watchQuery` and `mutation`.** The guide uses hooks.
- **In a route, call a function with a `ConvexHttpClient` whose `fetch` has a time limit.** The guide uses `fetchMutation`.

[Deployment](deployment.md#the-data-service) says how a build deploys `convex/`, and [`test-environment/convexBackend.ts`](../../test-environment/convexBackend.ts) how the end-to-end tests run it.

## Running the data service on this machine

Convex's CLI runs Convex's own backend here, with no account, as its guides to [local deployments](../../node_modules/convex/docs/cli/local-deployments-for-dev.mdx) and [agent mode](../../node_modules/convex/docs/cli/background-agents.mdx) describe. It keeps the backend's data in `.convex/`, and writes its address to `.env.local`. Git ignores both.

- **`npm run data-service` runs it until stopped,** at `http://127.0.0.1:3210`. It deploys `convex/` to it, and writes the generated code again, each time a file there changes.
- **`npm run data-service:codegen` runs it once,** to write the generated code. Run it after adding, removing or renaming a file in `convex/`, or updating `convex` or a component, unless `npm run data-service` is running.
- **Run one at a time, in one checkout at a time.** The end-to-end tests run it too, as [End-to-end testing](testing/end-to-end-testing.md#before-a-run) says.

## Lint

`npm run lint` runs Convex's recommended rules on `convex/`, from `@convex-dev/eslint-plugin`. Convex's [linting guide](../../node_modules/convex/docs/linting/overview.mdx) says what each rule wants.

- **After updating the plugin, bring the list in `.oxlintrc.json` in line with it.** A test in [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) fails while the two differ.
- **Keep `package.json`'s `overrides` entry for the plugin,** until the plugin loads without it.

## Type check

`npm run typecheck` checks `convex/` twice: with the repository's settings, then with [`convex/tsconfig.json`](../../convex/tsconfig.json), as Convex does before it deploys.

- **Import into `convex/` only a module that passes both.** Convex's settings lack some of what the app's have, such as `Temporal`. Wrong: a function that imports a module holding a booking's date as a `Temporal` value.
- **When only the second check fails, look at what the function imports.** The script's last line says when that is so. The error names the module that Convex's settings refuse.

## Tests

- **Test what `convex/model/` decides directly,** in a `*.test.ts` file beside it, with no Convex in the test.
- **Test a function with `convex-test`,** in a `*.test.ts` file beside it, as [Convex's guide to it](../../node_modules/convex/docs/testing/convex-test.mdx) shows. Its "Limitations" says what such a test can't show.
- **Pass `convexTest` the file's own `import.meta.glob`,** the guide's first example.
- **Move a scheduled function's time with Vitest's fake timers,** as the guide's "Scheduled functions" shows: `vi.useFakeTimers()` before each test and `vi.useRealTimers()` after. Use them for nothing else. Lint allows them in `convex/`'s test files only.
  - Wrong: fake timers in a test of `convex/model/`, whose code takes the time as an argument.

They run in Vitest's `edge-runtime` environment, as that guide sets up. [Testing conventions](testing/testing-conventions.md#which-project-a-test-belongs-in) says which project runs them.

## Changing this document

The reasons for these rules are in [convex.meta.md](convex.meta.md). Read it only when changing or questioning a rule here.
