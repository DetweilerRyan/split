# Convex: reasons

Why [convex.md](convex.md) is as it is, and where the repository departs from a Convex guide.

## Departures from Convex's guides

- **`convex/tsconfig.json` extends the repository's,** where Convex's own template stands alone. The reason is under [Generated code and settings](#generated-code-and-settings).
- **The agent rules live in this procedure, not in a block in `AGENTS.md`,** which is what Convex's CLI writes. The reason is in the same section.
- **`convex-test` is inlined for Vitest,** in the `convex` project's `server.deps.inline`, which Convex's guide doesn't mention. `convexTest(schema)` finds the functions with Vite's `import.meta.glob`, which Vite fills in only for a package it transforms: without it, with `convex-test` 0.0.76 and Vitest 5.0.5 on 2026-12-24, every test failed with "glob is not a function".
- **`npm run convex:codegen` and the tests' backend set `CONVEX_AGENT_MODE=anonymous`,** where the guide's setup script is a bare `npx convex dev --once`. Set, the CLI never asks for a login, whatever shell it's run from.

## Running a backend

- **`npm run convex`'s ports are fixed,** at 3210 and 3211, with `--local-cloud-port` and `--local-site-port`, which the CLI takes and doesn't list in its help. Left alone, the CLI takes the next free port when its usual one is taken, and prefers whichever ports it last used, so the address in `.env.local` and the port a person publishes from the sandbox could each move.
  - **Cost:** an update of `convex` could drop the options, and the command would then fail to start.
- **Sandbox setup runs the backend once,** as Convex's agent-mode guide has a setup script do, since the CLI downloads the backend the first time it runs one and [a test never downloads](testing/testing-conventions.md#tests-stay-offline).
- **Convex's generated code is imported only from `app/`.** `src/` may not import upward out of itself, and its layers take what they need as interfaces a composition root fills, as [Composition roots](composition-roots.md) says.

## Lint

- **Convex's own plugin, run by oxlint,** as Convex's linting guide sets it up for oxlint.
  - **Option not taken: rules of our own.** [#531](https://github.com/DetweilerRyan/split/pull/531) had about 290 lines of them, as read on 2026-12-24, to refuse Node's modules in `convex/`, which Convex's deploy refuses anyway.
  - **Cost:** the plugin expects ESLint, so installing it brings ESLint and `typescript-eslint`'s parser, 75 packages in all on 2026-12-24, none with an install script. Nothing runs ESLint.
- **`package.json` overrides `ts-api-utils`'s `typescript` to 5.9.3.** The plugin's parser needs TypeScript 5 and brings its own copy. npm placed `ts-api-utils`, which the parser loads, beside the repository's TypeScript 7.0.2, whose JavaScript API has no `TypeFlags`: the plugin then failed to load, with "Cannot read properties of undefined (reading 'Intrinsic')", on 2026-12-24. The override makes npm place it beside the plugin's TypeScript.
  - **Reopen when:** `typescript-eslint` supports TypeScript 7, or the plugin drops its parser. Remove the override then.
- **The rule list is written out in `.oxlintrc.json`,** where Convex's guide reads it from the plugin in an `oxlint.config.ts`. The repository's config is JSON, which can't import it.
  - **Cost:** a rule the plugin adds to its recommended list isn't on here until someone adds it.
- **Three of the plugin's rules are off, as the plugin has them:** `import-wrong-runtime`, `no-collect-in-query` and `require-access-control`. The last would flag every function here, which check no caller: a room's id is all a caller needs, as [the folder's sidecar](../../convex/README.meta.md#who-may-call-them) says. Convex's best practices take an unguessable id as access control.

## Tests

- **A Vitest project of its own for `convex/`,** as Convex's `convex-test` guide sets up a repository that also tests a frontend.
  - **Option not taken: a `// @vitest-environment edge-runtime` comment in each test file,** in the `unit` project. A test file without the comment would run in Node and say nothing.
  - **Cost:** `npm test` and the Stop hook each name the project, since both name the projects they run.
- **`@edge-runtime/vm` hides none of Node's globals under Vitest,** which copies that environment's globals onto Node's and runs the test in Node (checked on 2026-12-24 with Vitest 5.0.5). Convex recommends it, and its deploy is what refuses a Node-only import.

## Generated code and settings

- **`convex/_generated/` is committed,** as [Convex's documentation](https://docs.convex.dev/understanding/workflow) said to on 2026-12-24, so a fresh checkout type-checks without running Convex.
  - **Option not taken: leaving it out, and naming each function as text.** #531 did, on 2026-12-24. It lost the types of every call, needed a made-up entry for `convex-test` to find the folder, and ruled out Convex's components, which are reached through generated code.
- **The formatter leaves it alone.** Convex writes it again in its own format on each run.
- **`convex/tsconfig.json` extends the repository's,** where Convex's own template stands alone. Convex bundles the functions with the nearest `tsconfig.json`, and so does the type-aware lint: standing alone, it lost the `@/` alias and the stricter checks the rest of the code is held to. Convex's CLI writes its template whenever the file is missing, so it can't be left out.
- **Convex's CLI is told not to write to `AGENTS.md`,** in `convex.json`. It adds a block that points agents at `what-to-use-when.md`, and adds it again whenever it's removed. The procedure's first section points at the same guidance in the repository's own form, as [Next.js's](nextjs.md#nextjss-guides) does, since `AGENTS.md` is kept to a map.
