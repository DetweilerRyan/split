# Convex: reasons

Why [convex.md](convex.md) is as it is.

## Convex's guides

- **Convex's agent skills aren't installed.** Its CLI offers them, with `npx skills add convex/agent-skills`. Read on 2026-12-30, at that repository's commit of 2026-12-16, there were 31, of which 29 were generated from another system of Convex's and synced several times a week.
  - **Why not:** the skills for writing Convex code send an agent to the guides in `node_modules/convex/docs/`, which the procedure already makes the first read. Three contradict this repository: one says not to set `CONVEX_AGENT_MODE=anonymous`, one calls a public function with no sign-in check critical, and the entry skill has an agent reach for Convex for any backend. The other 26 add a feature the app lacks or operate a cloud deployment.
  - **Taken from them:** the three rules the bundled guides and the lint plugin don't state: a `returns` validator on every function, a check for a component before writing by hand, and the installed types over a guide.
  - **Cost:** nothing tells a session about a rule Convex adds to a skill later.
  - **Reopen when:** the app has a cloud deployment to operate, where the skills for costs, backups, migrations and monitoring apply, or sign-in, where the authorization skill does.

## Where its name goes

- **Why it's called the data service is in [Naming's sidecar](naming.meta.md#a-services-name).**
- **The folder is `convex/`,** which Convex's CLI and its lint plugin's `files` glob expect. `convex.json` can rename it.

## Writing a function

- **zod holds every rule, and `v` only the wire type,** so a value's rule is written once. Convex's validators are structural: `v.string()` takes no length or pattern in 1.52.0.
  - **Where it came from:** `presence:heartbeat` on 2026-12-30, which limited a user id to 300 characters while the domain's schemas said what one is.
  - **Option not taken: generating the `v` validators from zod,** with `zodToConvex` from `convex-helpers` (0.1.140, kept by Convex's team, zod 4 since October 2025). Every argument on that day was a string, a number or bytes, so there was no shape for the two to disagree on.
  - **Option not taken: that package's `zCustomMutation`,** which parses with zod for you. It answers a failed parse with a `ConvexError` it words itself, where a caller's mistake is a plain `Error` here.
  - **Reopen when:** a function takes an object a zod schema already describes. Writing its shape again in `v` would be a second copy.
- **A plain `Error` is written for the log.** Convex's error-handling guide, in 1.52.0 and read on 2026-12-30, says a production deployment gives a caller only the function's name and "Server Error", passes a `ConvexError`'s data on whole, and logs every error in full.
- **A component is checked for first,** since one written by hand is ours to test and keep. A 99-line module of ours for presence on a phone, written for #535 and reviewed on 2026-12-24, had four faults that `@convex-dev/presence`'s own hook didn't.
- **`returns` is asked for in words,** since it documents what a caller gets and Convex checks it on each call. The plugin's twelve rules, listed in Convex 1.52.0's lint guide and read on 2026-12-30, have none for it, and Convex's best practices don't ask for it.
- **What a function decides is in `convex/model/`,** the folder Convex's best practices name. It is this folder's private module, as a route has one beside it: not shared, and kept apart from the framework.
  - **Cost:** each file there appears in Convex's generated `api` as a module with no functions.
- **`convex/` may not import a phone's sync, `src/sync/`.** Nothing there is used by a function on 2026-12-29.
  - **Reopen when:** a phone's sync and a function need the same code, and it fits neither `src/domain/` nor `src/utils/`.

## Calling a function from the app

- **Convex's generated code is imported only from `app/`.** `src/` may not import upward out of itself, and its layers take what they need as interfaces a composition root fills, as [Composition roots](composition-roots.md) says.
- **`convex/react` and every Convex component are imported only in a composition root,** where Convex's React guide has any component call its hooks. A component that calls `useQuery` knows which service keeps its data, and has to change when that does.
  - **Option not taken: naming only a component's `/react` entry.** `@convex-dev/presence` also exports hooks from `/react-native` and a React component from `/facepile` (version 0.4.1, read on 2026-12-29), so a rule over one entry's name missed both.
  - **Cost:** a module beside the root declares the part of Convex's client it uses in its own words, and the compiler checks the root's client against it. A test in `src/domain/` or `src/services/` is refused the client too, since those folders' own import rules replace the one that lets a test in.
- **The room's document is watched with the client's `watchQuery`, and written with its `mutation`,** where Convex's React guide uses `useQuery` and `useMutation`. The room's sync isn't a component: it feeds a Yjs document, and outlives the screen that opened it, for as long as [the room's root](../../app/r/[room]/_room-view/RoomView.root.tsx) keeps a room nobody is looking at.
- **The one client is kept on `globalThis`, made on first use,** where the guide makes it at the top of a module. Fast Refresh runs an edited module again, which would open a second client beside the first, as the root's own comment says, and the URL is checked when it's read.
- **The MCP route makes a `ConvexHttpClient` for each call,** where Convex's Next.js guide calls `fetchMutation` in a route handler. In convex 1.52.0, read on 2026-12-29, `fetchMutation` makes the same client underneath, and only the client takes a `fetch`, which the limit on how long a call may take needs.
  - **Cost:** a line to build the client, and the URL passed by hand.
  - **Reopen when:** `fetchMutation` takes a time limit or a `fetch`.

## Running the data service on this machine

- **`npm run data-service`, `npm run data-service:codegen` and sandbox setup set `CONVEX_AGENT_MODE=anonymous`,** where Convex's guide has a bare `npx convex dev`. Set, the CLI runs a backend on this machine and never asks for a login, whatever shell it's run from. Unset, it does that only in a shell with no terminal, by Convex's agent-mode guide for 1.52.0.
  - **Cost:** Convex's bundled guides don't mention the variable, and the CLI calls the mode beta each time it runs.
- **`npm run data-service`'s ports are fixed,** at 3210 and 3211, with `--local-cloud-port` and `--local-site-port`, which the CLI takes and doesn't list in its help. Left alone, the CLI takes the next free port when its usual one is taken, and prefers whichever ports it last used (its source in `convex` 1.52.0, read on 2026-12-24), so the address in `.env.local` and the port a person publishes from the sandbox could each move.
  - **Cost:** a second checkout's `npm run data-service` fails with "Requested port 3210 is not available" while the first runs. An update of `convex` could drop the options, and the command would then fail to start.
- **Every command that runs Convex's CLI unsets `TZ`,** which a sandbox sets. Convex's backend didn't start with it set, as tried on 2026-12-24 with `convex` 1.51.2.
- **One at a time, in one checkout at a time:** Convex's CLI keeps one local backend for a project, and `npm run data-service` takes fixed ports.
- **Sandbox setup runs the backend once,** as Convex's agent-mode guide has a setup script do, since the CLI downloads the backend the first time it runs one and [a test never downloads](testing/testing-conventions.md#tests-stay-offline).
  - **It passes `--codegen disable`,** so setting up a sandbox never rewrites a file git tracks.
  - **Cost:** it deploys `convex/` to the local backend on every start, about a second, where a check that the backend is already there would skip it. The CLI has no command that only fetches.

## Lint

- **Convex's own plugin, run by oxlint,** with the `files` glob and the ignored folder Convex's guide for oxlint gives.
  - **Option not taken: rules of our own.** [#531](https://github.com/DetweilerRyan/split/pull/531) had about 290 lines of them, as read on 2026-12-24, to refuse Node's modules in `convex/`, which Convex's deploy refuses anyway.
  - **Cost:** the plugin expects ESLint, so installing it brings ESLint and `typescript-eslint`'s parser, 75 packages in all on 2026-12-24, none with an install script. Nothing runs ESLint.
- **`package.json` overrides the TypeScript that `ts-api-utils` pairs with, under the plugin, to `^5.9.2`,** the range the plugin asks of its own TypeScript. The plugin's parser needs TypeScript 5 and brings a copy. Without the override, npm placed `ts-api-utils`, which the parser loads, beside the repository's TypeScript 7.0.2, whose JavaScript API has no `TypeFlags`: the plugin then failed to load, with "Cannot read properties of undefined (reading 'Intrinsic')", on 2026-12-24.
  - **Option not taken: an override for every `ts-api-utils`, pinned to 5.9.3.** It would also apply to a package that later brings its own, and would split from the plugin's TypeScript when that moves on.
  - **Cost:** it rests on where npm places a package, which npm doesn't promise. npm applies a changed override only when the plugin is installed afresh. If the placement changes, the plugin fails to load, and `npm run lint` and `oxlintrc.real.test.ts` fail.
  - **Reopen when:** `typescript-eslint` supports TypeScript 7, or the plugin drops its parser. The override has no use after either.
- **The rule list is written out in `.oxlintrc.json`,** where Convex's guide reads it from the plugin in an `oxlint.config.ts`. The repository's config is JSON, which can't import it, so a test compares the two.
- **Three of the plugin's rules are off, as the plugin has them:** `import-wrong-runtime`, `no-collect-in-query` and `require-access-control`. The last would flag every function here, which check no caller: a room's id is all a caller needs, as [the folder's sidecar](../../convex/README.meta.md#who-may-call-it) says. Convex's best practices take an unguessable argument, such as a UUID, as access control.

## Type check

- **`npm run typecheck` checks `convex/` a second time, with `convex/tsconfig.json`.** Convex type-checks the functions with that file before it deploys them, and the repository's own settings pass what it refuses. On 2026-12-30 a function that imported a module naming `Temporal` passed every definition-of-done check, and the data service then failed to start.
  - **Checked on 2026-12-31:** with such an import, `tsc --noEmit` exited 0, and `tsc --noEmit -p convex/tsconfig.json` exited 1 with "Cannot find name 'Temporal'".
  - **Option not taken: leaving it to Convex's CLI,** which checks at each deploy. No definition-of-done check deploys until the end-to-end tests start the data service, which found that failure fifteen minutes after its commit.
  - **Cost:** 0.3 s on each run and each stop, of 1.4 s for both passes, measured on 2026-12-31.
  - **Reopen when:** the two settings check `convex/` alike, so the second pass can find nothing the first doesn't.
- **The script says when only the second check failed.** Its error can name a file outside `convex/`, which the editor's settings pass. Checked on 2026-12-31 by [a review](https://github.com/DetweilerRyan/split/pull/542#discussion_r5113071687): a function imported a module that names `Temporal`, and the one line printed named that module.
  - **Option not taken: a clause in the engineering index's row for this guide.** It reaches a session only when it reads the index again, and the line is printed at the failure.
  - **Option not taken: running the second check when the first fails.** It would print the first check's errors again for each file `convex/` imports.

## Tests

- **A Vitest project of its own for `convex/`, named `data-service`,** as Convex's `convex-test` guide sets up a repository that also tests a frontend.
  - **Option not taken: a `// @vitest-environment edge-runtime` comment in each test file,** in the `unit` project. A test file without the comment would run in Node and say nothing.
  - **Cost:** `npm test` and the Stop hook each name the project, since both name the projects they run.
- **A test in `convex/` may use Vitest's fake timers, which lint refuses everywhere else.** A scheduled function runs on the clock and timers that `convex-test` reads itself (0.0.76, read on 2026-12-31), so a test can't pass it a fake of either, which is what [testing conventions](testing/testing-conventions.md#replacing-external-dependencies) asks. Convex's guide moves them with fake timers, and the presence component's own tests do.
  - **Where it came from:** `presence:heartbeat` hands the component an interval, and no test showed a quiet phone going offline after it. A review on 2026-12-24 changed the interval handed over, and every test passed.
  - **Option not taken: an end-to-end scenario that cuts a phone off and waits.** It shows the real thing, and adds about 30 seconds of waiting to each browser project.
  - **Option not taken: reading the deadline the component stores.** `convex-test` can't read a component's tables.
  - **Cost:** the first exception to that ban. The ban's reason, that fake timers change the timers under every module, holds least here: such a test loads only the functions and Convex's library.
- **Each test file passes `convexTest` its own `import.meta.glob`,** the guide's first example.
  - **Option not taken: `convexTest(schema)`, which finds the functions itself.** `convex-test` 0.0.76 looks for `convex/` beside its own `node_modules`. In a checkout that shares another's `node_modules`, the tests then ran the other checkout's functions, and passed with this one's broken, as tried on 2026-12-24. `vitest related` also found no test for a changed function, since Vitest doesn't follow an import through `node_modules`.
- **The project runs in the `edge-runtime` environment,** as the guide says to.
  - **Cost:** it doesn't catch a Node-only import. Under Vitest 5.0.5 that environment's globals are copied onto Node's and the test runs in Node, as checked on 2026-12-24. Convex's deploy is what refuses such an import.

## Generated code and settings

- **`convex/_generated/` is committed,** as Convex's [Other recommendations](../../node_modules/convex/docs/understanding/best-practices/other-recommendations.mdx) says to, so a fresh checkout type-checks without running Convex.
  - **Option not taken: leaving it out, and naming each function as text.** #531 did, on 2026-12-24. It lost the types of every call, needed a made-up entry for `convex-test` to find the folder, and ruled out Convex's components, which are reached through generated code.
- **The formatter leaves it alone.** Convex writes it again in its own format on each run.
- **`convex/tsconfig.json` extends the repository's,** where Convex's own template stands alone. Convex bundles and type-checks the functions with the nearest `tsconfig.json`, and so does the type-aware lint: standing alone, it lost the `@/` alias and the stricter checks the rest of the code is held to. Convex's CLI writes its template whenever the file is missing, so it can't be left out.
- **`aiFiles` is off in `convex.json`,** as `agentRules` is in [`next.config.ts`](nextjs.md#nextconfigts). On, Convex's CLI adds a block to `AGENTS.md` that points agents at `what-to-use-when.md`, and adds it again whenever it's removed. The procedure's first section says the same, since `AGENTS.md` is kept to a map.
  - **Cost:** the same setting stops the CLI telling an agent when a newer `convex` is out, and stops it installing Convex's agent skills, which it fetches with `npx skills add convex/agent-skills`.
