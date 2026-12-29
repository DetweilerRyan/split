# Convex: reasons

Why [convex.md](convex.md) is as it is.

## Where its name goes

- **Outside its own machinery, Convex is called the data service,** for what it does: it keeps the app's data and sends each change to every phone as it happens. A document, a script or a test project named for the vendor has to be renamed when the vendor changes, and teaches a reader a product where they need an outcome.
  - **Option not taken: "the rooms' server".** Rooms are all it keeps today, and the name would be wrong the day it keeps something else.
  - **Option not taken: "the backend".** That takes in the app's own server, which Next.js runs.
  - **Cost:** a reader has to learn once that the data service is Convex. `convex/README.md` and this procedure say so.
- **`npm run convex:codegen` keeps Convex's name,** since only someone changing `convex/` runs it.
- **The folder is `convex/`,** which Convex's CLI and its lint plugin's `files` glob expect. `convex.json` can rename it.

## Writing a function

- **What a function decides is in `convex/model/`,** the folder Convex's best practices name. It is this folder's private module, as a route has one beside it: not shared, and kept apart from the framework.
  - **Cost:** each file there appears in Convex's generated `api` as a module with no functions.
- **`convex/` may not import a phone's sync, `src/sync/`.** Nothing there is used by a function on 2026-12-29.
  - **Reopen when:** a phone's sync and a function need the same code. Move that code to `src/domain/` or `src/utils/` if it fits their rules, and allow `src/sync/` if it doesn't.

## Running the data service on this machine

- **`npm run data-service`, `npm run convex:codegen` and sandbox setup set `CONVEX_AGENT_MODE=anonymous`,** where Convex's guide has a bare `npx convex dev`. Set, the CLI runs a backend on this machine and never asks for a login, whatever shell it's run from. Unset, it does that only in a shell with no terminal, by Convex's agent-mode guide for 1.52.0.
  - **Cost:** Convex's bundled guides don't mention the variable, and the CLI calls the mode beta each time it runs.
- **`npm run data-service`'s ports are fixed,** at 3210 and 3211, with `--local-cloud-port` and `--local-site-port`, which the CLI takes and doesn't list in its help. Left alone, the CLI takes the next free port when its usual one is taken, and prefers whichever ports it last used, so the address in `.env.local` and the port a person publishes from the sandbox could each move.
  - **Cost:** a second checkout's `npm run data-service` fails with "Requested port 3210 is not available" while the first runs. An update of `convex` could drop the options, and the command would then fail to start.
- **Both commands unset `TZ`,** which a sandbox sets and Convex's backend won't start with.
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
- **Three of the plugin's rules are off, as the plugin has them:** `import-wrong-runtime`, `no-collect-in-query` and `require-access-control`. The last would flag every function here, which check no caller: a room's id is all a caller needs, as [the folder's sidecar](../../convex/README.meta.md#who-may-call-them) says. Convex's best practices take an unguessable argument, such as a UUID, as access control.

## Tests

- **A Vitest project of its own for `convex/`, named `data-service`,** as Convex's `convex-test` guide sets up a repository that also tests a frontend.
  - **Option not taken: a `// @vitest-environment edge-runtime` comment in each test file,** in the `unit` project. A test file without the comment would run in Node and say nothing.
  - **Cost:** `npm test` and the Stop hook each name the project, since both name the projects they run.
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
