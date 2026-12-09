# `vi/by-name`: reasons

The reasons for [`vi/by-name`](vi.md). Read this only when changing or questioning the rule.

## Design

- **Asked for by the owner** in review round 1 of #299's second pull request ([decision](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7562060298)): fix the alias gap in the `vi.stubGlobal` and `vi.useFakeTimers` bans in that pull request. The owner named four forms: `import { vi as v }`, vitest's `vitest` export, a namespace import of vitest, and `const w = vi`.
- **The gap:** `no-restricted-properties` matches the object by its name, `vi`. Under another name, `v.useFakeTimers()` passes it. It does catch `vi['useFakeTimers']`, so this rule allows a computed name that's a string. `const { useFakeTimers } = vi` is reported by both, since this rule refuses `vi` as a value.
- **A whitelist of where `vi` may stand,** not a list of forms to refuse: `vi.name`, `vi['name']`, a key, another object's property, an import specifier, a type. Anything else is reported, so a form nobody listed, such as `use(vi)` or `vi[name]`, is refused too.
- **A local JS plugin, on at the top level,** beside `functional`, `readonly`, `property` and `render`, so it needs no new dependency. No override sets it, so the overrides that repeat the `no-restricted-properties` list can't drop it.
- **Syntax only,** as the repository's other plugins are. It knows vitest's import by its source, `'vitest'`, and `vi` by its name.
- **Nothing in the repository used any of the forms** when the rule was added, so it guards future tests, as the bans it protects do.

## Options not taken

oxlint 1.93 was checked for built-in rules first:

- **`no-restricted-imports` with `importNames: ["vitest"]`** refuses the `vitest` export and a namespace import, but it can't refuse a renamed `vi` without refusing `vi` itself. The overrides for `src/domain/` and `src/services/` also set `no-restricted-imports`, whose options would replace a top-level entry, so each would have to repeat it.
- **`vitest/no-restricted-vi-methods`** follows a renamed `vi` and the `vitest` export to the method called, but not `const w = vi` or a namespace import.
- **`no-restricted-syntax`,** which could refuse `const w = vi` by a selector, isn't in oxlint 1.93.
- **A mix of those and a JS rule for the rest** would split one ban over three rules, two of which overrides could replace. One rule covers all four forms.
