# `naming/no-library-words`: reasons

The reasons for [`naming/no-library-words`](naming.readme.md). Read this only when changing or questioning the rule.

Each description of the rule and the domain's code below is as [#340](https://github.com/DetweilerRyan/split/pull/340) left it on 2026-12-10.

## Design

- **Asked for by the owner** on [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10. It asked for a lint rule over identifiers in `src/domain/` that refuses `peer`, `awareness`, `presence`, `clientId`, `disconnected`, `liveblocks` and `yjs`, working the way `.gplintrc` keeps implementation words out of feature files.
- **It would have caught #316's case.** Run on `src/domain/receipt/roomSnapshot.ts` as it was on `main` before #316 (104d45e), it reports `peers` and the `'disconnected'` case of `connection`'s status. It reports each test's `peers: []` too.
  - **`connection` itself isn't reported,** since it isn't on the owner's list. Its union's `'disconnected'` case is, which is why the rule reads string literal types as well as identifiers.
- **A union's cases written as values count too,** as an independent review of [#340](https://github.com/DetweilerRyan/split/pull/340) found: `z.enum([…])`, `z.literal(…)` and `[…] as const` hold a domain's states, and `z.literal` is used in `src/domain/`. So do quoted keys and private names. Each is a parent the rule checks a string literal's place against, so other strings stay free.
- **Whole words, from the name's case, digits and underscores,** not substrings. A substring match reported `TypeError`, whose letters hold `peer`, in the domain's tests.
- **The words are an option in `.oxlintrc.json`,** as `.gplintrc`'s patterns are in its config. The plugin stays free of this repository's words, and the config owns the list.
- **Syntax only,** as the repository's other plugins are.
- **A local JS plugin,** since oxlint has no `id-denylist` or `id-match`, and no new dependency was wanted.

## Comments

- **The naming rule covers the domain's comments,** a call made on #336, which the owner left open: whether "what a peer stored" in `roomSnapshot.ts` breaks it. A comment's words become the next name, and a reader of the domain shouldn't need the library to follow it. The domain's comments were reworded with it.
- **The rule doesn't check comments.** `presence` and `peer` are English words a comment may use plainly, such as "the presence of a tip". A check would need disables where nothing is wrong. Review checks comments instead.
- **What would reopen it:** a library word reaching a domain comment again after review, which would make a comment check worth its disables.
