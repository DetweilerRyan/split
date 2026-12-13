# `vi/by-name`: reasons

The reasons for [`vi/by-name`](vi.readme.md). Read this only when changing or questioning the rule.

Each description of the rule and the repository's config below is as [#306](https://github.com/DetweilerRyan/split/pull/306) left it on 2026-12-09.

## Design

- **Asked for by the owner** in review round 1 of #299's second pull request ([decision](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7562060298)): fix the alias gap in the `vi.stubGlobal` and `vi.useFakeTimers` bans in that pull request. The owner named four forms: `import { vi as v }`, vitest's `vitest` export, a namespace import of vitest, and `const w = vi`.
- **The gap:** `no-restricted-properties` matches the object by its name, `vi`. Under another name, `v.useFakeTimers()` passes it. It does catch `vi['useFakeTimers']`, so this rule allows a computed name that's a string. `const { useFakeTimers } = vi` is reported by both, since this rule refuses `vi` as a value.
- **A whitelist of where Vitest's `vi` may stand,** not a list of forms to refuse: `vi.name`, `vi['name']`, or a type. Anything else is reported, so a form nobody listed, such as `use(vi)`, `vi[name]` or a class field, is refused too.
- **It follows the binding, not the name,** since the review of the rule's first version ([round 2](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7562945359)). That version checked every identifier named `vi`, so it reported what isn't Vitest's: a method signature or abstract method, an enum member such as Vietnamese's locale code, a type-only import, and a parameter of that name. And its whitelist of syntax around the name let `{ w: vi }`, a class field `w = vi`, `obj[vi]` and `import { 'vi' as v }` through. From then on, it took the references oxlint's scope analysis gives for the binding a value import of vitest makes, and for the global `vi`, which Vitest's `globals` option gives, where the file declares none.
- **The global counts in both forms scope analysis gives it,** since [round 3](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7563620482): an unresolved reference, as with the repository's config, and a variable of the global scope with no definition in the file, as `globals` or `env.vitest` in the config would make it. Reading only the first would let the rule go quiet if the config ever declared `vi`.
- **`vi.property.test.ts` checks it against a grammar of test files,** as property testing's "generate the dodges and the look-alikes" asks, since the example tests had missed those four forms.
- **A local JS plugin, on at the top level,** beside `functional`, `readonly`, `property` and `render`, so it needs no new dependency. No override sets it, so the overrides that repeat the `no-restricted-properties` list can't drop it.
- **No type information:** it knows vitest's import by its source, `'vitest'`, and `vi` by the binding the import gives.
- **Nothing in the repository used any of the forms** when the rule was added, so it guards future tests, as the bans it protects do.

## Options not taken

oxlint 1.93 was checked for built-in rules first:

- **`no-restricted-imports` with `importNames: ["vitest"]`** refuses the `vitest` export and a namespace import, but it can't refuse a renamed `vi` without refusing `vi` itself. The overrides for `src/domain/` and `src/services/` also set `no-restricted-imports`, whose options would replace a top-level entry, so each would have to repeat it.
- **`vitest/no-restricted-vi-methods`** follows a renamed `vi` and the `vitest` export to the method called, but not `const w = vi` or a namespace import.
- **`no-restricted-syntax`,** which could refuse `const w = vi` by a selector, isn't in oxlint 1.93.
- **`vitest/consistent-vitest-vi`** with `fn: "vi"` refuses vitest's `vitest` export, and each call through it, but not a renamed `vi`, a namespace import or `const w = vi` (checked on oxlint 1.93).
- **A mix of those and a JS rule for the rest** would split one ban over three rules, two of which overrides could replace. One rule covers all four forms.
