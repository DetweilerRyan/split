# `ambient/no-global-declarations`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that reports each way a file can give every file a type with no import: `declare global`, a `global` block, `declare module` with a quoted name, `export as namespace`, and a `.d.ts` with no top-level import or export. [Dependency direction](../../docs/engineering/dependency-direction.md)'s rules check imports, so a type handed on with no import would get past them. The rule checks syntax and the file's name only, so it needs no type information.

The plugin is one file, [`ambient.ts`](ambient.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads the plugin, and turns the rule on for every file it lints. No override turns it off.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

- **`declare global { … }`,** in any file, a root, a test, a story or a setup file included.
- **A `global { … }` block** inside a module declaration or a namespace.
- **`declare module 'name'`,** with or without a body: a declaration of a module by its quoted name, or an augmentation of a package's types.
- **`export as namespace Name`,** which makes a module's exports a global namespace, a UMD global.
- **A declaration file with no top-level import or export,** whose every declaration is global. A declaration file is a `.d.ts`, `.d.mts` or `.d.cts`, or a `.d.<ext>.ts` that types another kind of file, such as `styles.d.css.ts`. An empty one declares nothing, so it isn't reported. `import x = require('…')` and `export =` make a file a module; `import x = A.B` doesn't.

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

Some packages are typed by augmenting them. Put a disable comment on the line before the block, with a reason that says what it adds, as the owner decided. Not a file-wide one, and not a list of files in the rule's options:

```ts
// oxlint-disable-next-line ambient/no-global-declarations -- the chart library types its themes by augmentation; this adds only a colour name.
declare module 'chart-library' {
```

Add nothing from our own layers to such a block. Review checks that, since the comment turns the rule off for the block's own first line only: what the block declares isn't checked, but a `global` block nested in it, on a later line, is still reported.

## What it doesn't report

- **A namespace named by an identifier,** such as `namespace Shapes { }`. `typescript/no-namespace` refuses it.
- **A script-style `.ts` or `.js` file,** one with no import or export. `tsconfig.json`'s `"moduleDetection": "force"` makes it a module, so what it declares, a JSDoc `@typedef` included, stays its own. TypeScript leaves a declaration file global whatever that option says, which is why the rule reports one.
- **Next's generated `.next/types/` files,** which declare globals. Next writes them from the routes' paths, and git and oxlint ignore them.
- **What a disabled block adds.**

## Tests

- **[`ambient.test.ts`](ambient.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check it's on in every folder and honours a disable comment.

## Changing this document

The reasons for the rule, and the options not taken, are in [ambient.meta.md](ambient.meta.md). Read it only when changing or questioning the rule.
