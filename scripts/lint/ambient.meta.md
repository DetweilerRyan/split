# `ambient/no-global-declarations`: reasons

The reasons for [`ambient/no-global-declarations`](ambient.md). Read this only when changing or questioning the rule.

Each description of the rule and the repository's code below is as [#377](https://github.com/DetweilerRyan/split/pull/377) left it on 2026-12-12.

## Design

- **Asked for by the owner** on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441) on 2026-12-12, after its fourth review: "add the custom lint rule but i'd rather use a file wide dissable comment than a list of named files. or if we really do need to use a list of named files then let's not hard code the list in the custom lint rule but instead allow the custom lint rule to accept a list of except files as configuration".
- **The holes it closes,** both checked on 2026-12-12 with TypeScript, rev-dep and oxlint, which all passed them:
  - **The fourth review's:** a file exempt from [#370](https://github.com/DetweilerRyan/split/issues/370)'s check, such as a root, a test, a story, a setup file or a module outside `app/` and `src/`, imports a type from `src/sync/` and publishes it with `declare global`. Components then use it with no import.
  - **The third review's (A1):** a script-style file, a `.d.ts` or a `.ts` with no top-level import or export, imports inside `declare module 'x' { … }`, which oxlint's `no-restricted-imports` and rev-dep don't see, and publishes it with a `global` block.
- **On in every file oxlint lints,** the session's call on #377. The repository's `tsconfig.json` includes every `.ts` and `.tsx` file, so a declaration in `scripts/` or `e2e/` reaches a component as surely as one in `app/`.
- **Every quoted `declare module`, augmentations included.** An augmentation of a package, such as Vitest's `ProvidedContext`, can carry a type from our own layers to whatever reads the package's API.
- **A disable comment on the line before the block, not a file-wide one,** the session's call on #377. The owner preferred a comment in the file to a list of files. The rule reports the block's first line, so a next-line comment exempts that block alone, and a `declare global` added to the same file later is still reported. On 2026-12-12 two files needed one: `app/browser-commands.d.ts` and `app/service-tests.global-setup.ts`, each augmenting Vitest.
- **No list of files in the rule or its options,** since a comment works, as the owner preferred.
- **Syntax only,** as the repository's other plugins are.
- **A local JS plugin,** since oxlint's `typescript/no-namespace` ignores a module named by a string and lets `declare global` through, and no new dependency was wanted.

## Not taken

- **A ban on hand-written `.d.ts` files,** tried on 2026-12-12 for A1. oxlint's `no-restricted-imports` doesn't see an import inside a `declare module` block, and a script-style `.ts` file works the same way, so it wouldn't have closed the hole.
