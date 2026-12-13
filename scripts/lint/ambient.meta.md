# `ambient/no-global-declarations`: reasons

The reasons for [`ambient/no-global-declarations`](ambient.readme.md). Read this only when changing or questioning the rule.

Each description of the rule and the repository's code below is as [#377](https://github.com/DetweilerRyan/split/pull/377) left it on 2026-12-12.

## Design

- **Asked for by the owner** on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441) on 2026-12-12, after its fourth review: "add the custom lint rule but i'd rather use a file wide dissable comment than a list of named files. or if we really do need to use a list of named files then let's not hard code the list in the custom lint rule but instead allow the custom lint rule to accept a list of except files as configuration".
- **The holes it closes,** both checked on 2026-12-12 with TypeScript, rev-dep and oxlint, which all passed them:
  - **The fourth review's:** a file exempt from [#370](https://github.com/DetweilerRyan/split/issues/370)'s check, such as a root, a test, a story, a setup file or a module outside `app/` and `src/`, imports a type from `src/sync/` and publishes it with `declare global`. Components then use it with no import.
  - **The third review's (A1):** a script-style file, a `.d.ts` or a `.ts` with no top-level import or export, imports inside `declare module 'x' { … }`, which oxlint's `no-restricted-imports` and rev-dep don't see, and publishes it with a `global` block.
- **The fifth review's three,** on 2026-12-12, each closed as the session's call under the owner's decision to add the rule:
  - **`export as namespace`,** a UMD global: a `.d.ts` re-exporting `RoomProvider` with `export as namespace SyncNS` let components use `SyncNS.RoomProvider` with no import. The rule reports it.
  - **A JSDoc `@typedef {import('@/sync/…')}` in a script-style `.js` file,** pulled in with `import './x.js'`. `tsconfig.json`'s `"moduleDetection": "force"` makes such a file a module, and a script-style `.ts` file too; on 2026-12-12, `LeakK` and `LeakT` declared that way were no longer found, and the repository still typechecked, built and passed its tests with it.
  - **A script-style `.d.ts`,** which TypeScript keeps global even with `"moduleDetection": "force"`, as checked on 2026-12-12. The rule reports a non-empty `.d.ts` with no top-level import or export. After the sixth review, on 2026-12-12, it also matches `.d.mts`, `.d.cts` and `.d.<ext>.ts`, such as `styles.d.css.ts`, which TypeScript treats as declaration files too. On 2026-12-12, `app/browser-commands.d.ts` had `export {}`, and the ignored, generated `next-env.d.ts` imports `.next/types/`, so neither was reported.
- **Next's `.next/types/` files are left alone.** On 2026-12-12, `routes.d.ts` declared globals and `cache-life.d.ts` augmented `next/cache`. Next writes them from the routes' paths, not from our layers, and git and oxlint ignore the folder.
- **On in every file oxlint lints,** the session's call on #377. The repository's `tsconfig.json` includes every `.ts` and `.tsx` file, so a declaration in `scripts/` or `e2e/` reaches a component as surely as one in `app/`.
- **Every quoted `declare module`, augmentations included,** the session's call on #377. An augmentation of a package, such as Vitest's `ProvidedContext`, can carry a type from our own layers to whatever reads the package's API.
- **A disable comment on the line before the block, not a file-wide one,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441), 2026-12-12: "keep the next-line disable comments". The session proposed it, after the owner's first words preferred a file-wide comment to a list of files. The rule reports the block's first line, so a next-line comment exempts that block's first line alone: a `declare global` added to the same file later, or a `global` block nested in it on a later line, is still reported. On 2026-12-12 two files needed one: `app/browser-commands.d.ts` and `app/service-tests.global-setup.ts`, each augmenting Vitest.
- **No list of files in the rule or its options,** since a comment works, as the owner preferred.
- **Syntax and the file's name only,** the session's call on #377, as the repository's other plugins check syntax only.
- **A local JS plugin,** the session's call on #377, since oxlint's `typescript/no-namespace` ignores a module named by a string and lets `declare global` through, and no new dependency was wanted.

## Not taken

- **A ban on hand-written `.d.ts` files,** tried on 2026-12-12 for A1. oxlint's `no-restricted-imports` doesn't see an import inside a `declare module` block, and a script-style `.ts` file works the same way, so it wouldn't have closed the hole.
