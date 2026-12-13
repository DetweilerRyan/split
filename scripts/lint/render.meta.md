# `render/no-parse`: reasons

The reasons for [`render/no-parse`](render.readme.md). Read this only when changing or questioning the rule.

Each description of the rule and the app's code below is as [#215](https://github.com/DetweilerRyan/split/pull/215), #183's second pull request, left it on 2026-12-01.

## Design

- **Asked for by the owner** on [#183](https://github.com/DetweilerRyan/split/issues/183#the-rule), after noticing that `RestaurantModal` parsed the purchase date at render. The owner decided ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)): "A local oxlint rule bans only clear parse calls in the top level of components and hooks under `app/**`, not in handlers or callbacks. The calls are `JSON.parse`, `new URL(`, `Date.parse`, and zod's `parse`/`safeParse`."
- **zod's `decode` and `safeDecode` too,** which the owner's correction adds, as zod's parse for codecs ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7318696090)). It knows the calls by their method name, so any object's method of those names counts, as `JSON.parse` and `Date.parse` do. Their async forms aren't on the list, so it doesn't report them. It knows them by their method name, so any object's `parse` counts, as `JSON.parse` and `Date.parse` do.
- **Back to the decision as written,** after an independent review of #183's second pull request ([correction](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7318696090)). The first version was also on for `src/components/` and `src/hooks/`, reported functions named `parse…` or `decode…`, and missed `new URL(`.
- **A callback passed to anything but `memo` or `forwardRef` isn't a component,** as the owner's decision exempts callbacks. A second independent review found the rule named any callback after its variable, such as a `.transform` callback.
- **A route handler isn't a component.** Next.js names one in capitals, such as `POST`, and a request's body is parsed there. The review found the first version reported it.
- **Syntax only,** as the repository's other plugins are, so it needs no type information. It knows a component or hook by its name, as React's own rules of hooks do.
- **A local JS plugin,** beside `functional`, `readonly` and `property`, so it needs no new dependency ([PR 2's decisions](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7317121763)).
- **Its config tests live in `oxlintrc.real.test.ts`,** since an override's globs match paths relative to the config. That file already copies the config into a throwaway project laid out like the repository.

## What it skips, and why

- **A parse call in a helper a component calls,** such as `detailRows` in `RestaurantModal`, isn't reported. Following calls into other functions is beyond a syntax-only rule. So the case that prompted #183 was out of its reach twice over. The parse was in a helper, and it called `parsePurchasedAt` and `parseWebsiteLink`, which aren't on the owner's list. With #215, the store parsed those values instead.
- **A parse call inside `useMemo`, `useState`'s initialiser, or another callback that runs during render** isn't reported, since its nearest function is the callback. Reporting it would mean knowing which callbacks React calls during render, beyond the owner's narrow rule.

## Options not taken

- **A ban on parse calls anywhere in a component file.** It would refuse a form handler's parse. The owner's rule wants parsing there.
- **A type-aware rule** that knows a zod schema by its type. It would need type information for a check that names already make.
