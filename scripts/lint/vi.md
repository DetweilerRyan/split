# `vi/by-name`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that keeps Vitest's `vi` under its own name. The repository's bans on `vi.stubGlobal` and `vi.useFakeTimers` ([testing conventions](../../docs/engineering/testing/testing-conventions.md)) follow only the name `vi`, so this rule reports each way of reaching `vi` by another name. It checks syntax only, so it needs no type information.

The plugin is one file, [`vi.ts`](vi.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads it as a JS plugin, and turns the rule on at the top level. No override sets it, so it holds in every file, tests in `scripts/` and `e2e/` included.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

- **An import of vitest that names `vi` otherwise:** a renamed `vi`, vitest's `vitest` export, a namespace or default import, `import('vitest')`, and a re-export from vitest.
- **`vi` as a value of its own,** anywhere but `vi.name` or `vi['name']`. That covers `const w = vi`, an assignment, `{ vi }`, an argument, `export { vi }` and `vi[name]` with a computed name.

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
- **A property, key or class member named `vi`,** such as `page.vi` or `{ vi: 1 }`.
- **An import of `vi` or `vitest` from another module,** whose own `export { vi }` the rule reports.

## Tests

- **[`vi.test.ts`](vi.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the rule holds in a test anywhere.

## Changing this document

The reasons for the rule, and the options not taken, are in [vi.meta.md](vi.meta.md). Read it only when changing or questioning the rule.
