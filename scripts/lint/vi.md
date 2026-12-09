# `vi/by-name`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that keeps Vitest's `vi` under its own name. The repository's bans on `vi.stubGlobal`, `vi.useFakeTimers` and `vi.stubEnv` ([testing conventions](../../docs/engineering/testing/testing-conventions.md)) follow only the name `vi`, so this rule reports each way of reaching `vi` by another name. It follows `vi` through oxlint's scope analysis, so it needs no type information.

The plugin is one file, [`vi.ts`](vi.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads it as a JS plugin, and turns the rule on at the top level. No override sets it, so it holds in every file, tests in `scripts/` and `e2e/` included.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

- **A value import of vitest that names `vi` otherwise:** a renamed `vi`, by its name or as a string such as `'vi'`; vitest's `vitest` export; a namespace or default import; `import('vitest')`; and a re-export from vitest.
- **Vitest's `vi` as a value of its own,** anywhere but `vi.name` or `vi['name']`. That covers `const w = vi`, an assignment, `{ vi }`, `{ w: vi }`, a class field, an argument, `obj[vi]`, `export { vi }` and `vi[name]` with a computed name.
  - **Vitest's `vi` is the binding a value import of vitest gives,** or the global `vi`, as Vitest's `globals` option gives it, where nothing in the file declares one. That global counts whether the file leaves it unresolved, as the repository's config does, or the linter's config declares it, through oxlint's `globals` or a `vitest` env.

```ts
// ❌ The bans can't see the call
import { vi as v } from 'vitest';
v.useFakeTimers();

const w = vi;
w.stubGlobal('fetch', fakeFetch);

// ✅ Use vi by its name, and pass the code a fake instead
import { vi } from 'vitest';
const fetcher = vi.fn();
```

To fix one, import `{ vi }` from vitest and call its methods as `vi.name`.

## What it doesn't report

- **`vi` in a type,** such as `typeof vi.fn`, which reaches no value.
- **A type-only import or re-export of vitest,** such as `import type { vi as V }` or `import type * as T`, which reaches no value either.
- **Anything else named `vi`,** which isn't Vitest's: a property or key, such as `page.vi` or `{ vi: 1 }`; a class member, method signature or abstract method; an enum member, such as Vietnamese's locale code; a label; and a parameter or local, which shadows an import of `vi` inside its scope.
- **An import of `vi` or `vitest` from another module,** whose own `export { vi }` the rule reports.
- **`import()` of anything but a plain string,** such as a template literal or a variable, whose module the rule can't know.

## Tests

- **[`vi.test.ts`](vi.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`vi.property.test.ts`](vi.property.test.ts)** writes random test files from a small grammar that knows which lines the rule must report: `vi` by name, as a value, and look-alikes, among imports that reach it another way.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the rule holds in a test anywhere.

## Changing this document

The reasons for the rule, and the options not taken, are in [vi.meta.md](vi.meta.md). Read it only when changing or questioning the rule.
