# `ambient/no-global-declarations`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that reports a block that gives every file a type with no import: `declare global`, a `global` block, and `declare module` with a quoted name. [Dependency direction](../../docs/engineering/dependency-direction.md)'s rules check imports, so a type handed on with no import would get past them. The rule checks syntax only, so it needs no type information.

The plugin is one file, [`ambient.ts`](ambient.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads the plugin, and turns the rule on for every file it lints. No override turns it off.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

- **`declare global { … }`,** in any file, a root, a test, a story or a setup file included.
- **A `global { … }` block** inside a module declaration or a namespace.
- **`declare module 'name'`,** with or without a body: a declaration of a module by its quoted name, or an augmentation of a package's types.

```ts
// ❌ Every file gets SyncK, a type from src/sync/, with no import to check
import type { K } from '@/sync/store';
declare global {
  type SyncK = K;
}

// ✅ The type is exported, and each file that uses it imports it
import type { K } from '@/sync/store';
export type SyncK = K;
```

To fix one, export the type from a module and import it where it's used. Then the import rules see where it comes from.

## When a file must augment a package

Some packages are typed by augmenting them, such as Vitest's browser commands and `inject()`'s context. Put a disable comment on the line before the block, with a reason that says what it adds:

```ts
// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types `inject()` by augmenting `vitest`'s ProvidedContext; this adds only a URL string.
declare module 'vitest' {
```

Add nothing from our own layers to such a block. Review checks that, since the comment turns the rule off for the whole block.

## What it doesn't report

- **A namespace named by an identifier,** such as `namespace Shapes { }`. `typescript/no-namespace` refuses it.
- **A top-level `declare const` or `declare type` in a script-style file,** one with no import or export, which also reaches every file. It can't name a type from another file without an import, and `typescript/consistent-type-imports` refuses an `import('…')` type.
- **What a disabled block adds.**

## Tests

- **[`ambient.test.ts`](ambient.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check it's on in every folder and honours a disable comment.

## Changing this document

The reasons for the rule, and the options not taken, are in [ambient.meta.md](ambient.meta.md). Read it only when changing or questioning the rule.
