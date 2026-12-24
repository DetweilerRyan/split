# Code layout

Which folder a module belongs in, mostly under `src/`, and how a module imports one in another folder. Its rules serve [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) and [_earned complexity_](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it). What each layer may import, and the packages it keeps out, are rules in [Dependency direction](dependency-direction.md#the-rules), which `npm run lint` checks. Read it before an import that crosses from one layer to another.

## The layers

| Folder                          | Holds                                                                                                                                                            |
| :------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/utils/`                    | Generic helpers with no business rules, indexed in [its README](../../src/utils/README.md)                                                                       |
| `src/domain/<subject>/`         | Business rules, the receipt's shape and the room document's layout, one folder per subject                                                                       |
| `src/services/`                 | Code that talks to an outside service                                                                                                                            |
| `src/sync/`                     | Subscribing to the room's document, the sync providers, and persistence                                                                                          |
| `convex/`                       | The data service: what it keeps for the app, and the functions the app calls on it, as [Convex](convex.md) says                                                  |
| `app/`                          | Routes, and each route's own UI in a private folder beside it                                                                                                    |
| `src/components/`, `src/hooks/` | UI that more than one route uses, `src/components/` indexed in [its README](../../src/components/README.md). A `.gitkeep` keeps a folder with nothing shared yet |
| `src/components/ui/`            | Generic UI primitives, which may have one user, indexed in [its README](../../src/components/ui/README.md)                                                       |

The `app/`, `src/components/`, `src/hooks/` and `src/components/ui/` rows are UI. What UI below a composition root may import is in [Composition roots](composition-roots.md#the-strict-import-rule). Folders not in the table have no layer rule.

## Where a module goes

- **A business rule, or a type it decides, goes in `src/domain/<subject>/`,** even when only one component uses it today. Add a subject folder when no existing one fits. [Types and schemas](types-and-schemas.md#where-a-type-lives) says where its type lives.
- **The room document's layout, and every change to it, go in `src/domain/room/`,** the one domain folder that may import `yjs` itself, though no sync provider. [Sync](sync.md#the-room-document) says what the layout is.
- **A helper goes in `src/utils/` only if it knows nothing about receipts, money or rooms,** so it needs nothing [its rule](dependency-direction.md#the-rules) keeps out. One that does belongs in `src/domain/`. A generic zod schema, one that reads or refines a value without knowing what it's for, goes in `src/utils/schemas/`, one per file. A generic type helper goes in `src/utils/types/`, as [types and schemas](types-and-schemas.md#where-a-type-lives) says. Add a row for a new one to its folder's README.
- **Code that fetches from or calls an outside service goes in `src/services/`.** Pass it what it needs from a layer [its rule](dependency-direction.md#the-rules) keeps out, rather than importing it.
- **Server-only code goes beside its route under `app/api/`,** in the route's private folder, `app/api/<route>/_<route>-route/`. Server-only code two routes share goes in a private folder of `app/api/`, `app/api/_<name>/`, if it holds state or does I/O. That includes a call to an outside service that needs a secret, or a package `src/services/` keeps out. A pure module two routes share goes in `src/utils/` if it knows nothing about receipts, money or rooms, and otherwise in `src/domain/`, by the helper rule above. Nothing outside `app/api/` may import a module under `app/api/`, which [a rule](dependency-direction.md#the-rules) checks.
- **Code only one route or module uses lives beside it,** not in a shared folder, until a second one needs it.
  - **A route's own UI,** its components, hooks and display helpers, goes in a private folder in the route's folder under `app/`, named for the module it serves with a leading `_`, such as `app/<route>/_order-view/` for `OrderView`. Next.js keeps a folder that starts with `_` out of routing.
  - **In `app/`, a component with private parts gets a private folder of its own,** inside the folder that holds it, named for it with a leading `_`. For example, `_order-view/_summary/` holds `Summary` and its `SummaryRow`. A component with no parts sits directly in the folder.
  - **Code that routes or modules in one folder share stays in that folder.**
  - **Move it to `src/components/` or `src/hooks/`** when a second route needs it, not before. `npm run lint` fails a module there that isn't imported from two or more folders, not counting tests and test helpers, through [`scripts/check-shared-folders.ts`](../../scripts/check-shared-folders.ts).
- **A generic UI primitive goes in `src/components/ui/`, even while one folder uses it.** `npm run lint` skips that folder.
  - **A primitive would fit any app unchanged,** such as a `Popover` or a `Tabs`.
  - **It imports nothing that knows the app:** no domain type, store, service, nor module from `app/`.
  - **It names nothing of the app in its code or its words.**
  - **Its caller passes in what the app adds,** as a prop or a slot, such as the banner a `Popover` shows above its content.
  - **Everything else in `src/components/` and `src/hooks/` is a feature module,** which must have two users, as the rule above says.
  - Wrong: putting a `CheckoutSummary` in `src/components/ui/` so its one user passes the check. It shows the app's own data and words, so it lives beside its user.
  - Wrong: a `Popover` in `src/components/ui/` that imports its route's `OfflineBanner` and renders it itself. It takes the banner from its caller.
- **In `src/`, an abstraction gets a folder of its own:** each primitive in `src/components/ui/`, and any other module with private files. `src/components/ui/date-picker/` is one, for a `DatePicker`.
  - **Name its entry module for what it exports,** such as `date-picker/DatePicker.tsx`, and import it by that name.
  - **Put its readme, its sidecar, its stories, its tests and its test helpers beside the entry module.** The readme is the folder's `README.md`, as [Single source of truth](../prose/single-source-of-truth.md#a-modules-usage-document) says.
  - **Put its private files in an `internal/` folder there,** with their own tests and helpers, such as `date-picker/internal/monthGrid.ts`.
  - **Import a file in `internal/` only from the folder that holds that `internal/`.** `npm run lint` checks it, as [Dependency direction](dependency-direction.md#the-rules) says.
  - Wrong: `src/components/ui/_date-picker/monthGrid.ts`, beside `src/components/ui/DatePicker.tsx`. Only `app/` marks a private folder with a `_`.
  - Wrong: a `date-picker/index.ts` that re-exports `DatePicker`. An importer names the module itself.
- **A component's stories go beside it,** in `<Component>.stories.tsx`, as [Stories](stories.md#where-a-story-lives) says. A story doesn't count as a user of a module in `src/components/` or `src/hooks/`.
- **Keep a React component or hook out of any module a `unit` test loads,** directly or through another import. Give it a module of its own. The `unit` project builds code without the React Compiler, so such a file's coverage would split in two.
- **Display code is UI,** so it goes beside the UI that uses it, by the rule above, not in `src/utils/` or `src/domain/`.
- **The app's environment variables are parsed in `src/env.ts`,** as [types and schemas](types-and-schemas.md#the-environment) says. It sits at `src/`'s root, outside the layers.
- **A fact about a service the test suites run against goes in `test-environment/`,** at the repository's root, such as a dev server's image, port or fixed key. Neither suite owns it.
- **A new folder under `src/` that a layer rule should cover** needs a rule, added as [Adding or changing a rule](dependency-direction.md#adding-or-changing-a-rule) says, and a row in the table above.

## Imports

Each top-level folder that code imports from another, and how:

| Folder              | How a module outside it imports it                                                              |
| :------------------ | :---------------------------------------------------------------------------------------------- |
| `src/`              | Through the `@/` alias                                                                          |
| `app/`              | Relatively. It has no alias                                                                     |
| `e2e/`              | Relatively, only from the files [Dependency direction](dependency-direction.md#the-rules) names |
| `test-environment/` | Relatively, only from the files [Dependency direction](dependency-direction.md#the-rules) names |
| `convex/`           | Relatively, and only its `_generated/` folder, from `app/`. `src/` never imports it             |

- **Import a module in another folder of `src/` through the `@/` alias,** such as `@/domain/<subject>/<module>`, from `app/` and from `src/` alike. Within `src/`, import relatively only from the same folder, as `./<module>`, or from its own `internal/` folder, as `./internal/<module>`. `npm run lint` refuses a `../` import anywhere in `src/`, tests and stories included, as [Dependency direction](dependency-direction.md#when-it-fails) says.
- Wrong: `import { couponCode } from '../coupon/couponCode'` in `src/domain/basket/basketTotal.ts`. It reads `@/domain/coupon/couponCode`.
- **Import `src/` through `@/` from any other folder but `scripts/`,** such as `e2e/` or `.storybook/`.
- Wrong: `import { seatPlan } from '../../src/domain/table/seatPlan'` in `e2e/screenplay/<module>.ts`. It reads `@/domain/table/seatPlan`.
- **A file at the repository's root may import another folder relatively,** as `./src/<module>`, except `e2e/` and `test-environment/`, which only the importers [Dependency direction](dependency-direction.md#the-rules) names may import.
- **Within `app/`, import another of its folders relatively,** `../` included. `.storybook/` imports `app/` relatively too.
- **Import relatively in `scripts/`,** which Node runs without `tsconfig.json`'s aliases.
- Wrong: `import { roundCents } from '@/utils/roundCents'` in `scripts/<script>.ts`. Node can't resolve it, so it reads `../src/utils/roundCents.ts`.
- **Import `e2e/` only from the end-to-end suite,** its own files and its root. [Dependency direction](dependency-direction.md#the-rules) names them, and checks it.
- Wrong: `import { DEV_TOKEN } from '../../../e2e/devServer'` in `app/api/_rooms/rooms.service.test.ts`. The fact goes in `test-environment/`, and reaches the test through its root.
- **Give a test what it needs from `test-environment/` through its suite's root,** not by an import.
  - **A Vitest test reads it with `inject()`,** from what its `*.global-setup.ts` provides.
  - **An end-to-end step or task reads it from a Playwright option,** which `playwright.config.ts` sets in `use`.
  - Wrong: `import { DEV_TOKEN } from '../../../test-environment/devServer'` in `app/api/_rooms/rooms.service.test.ts`. The test reads `inject('devToken')`, which its global setup provides.
- **Give a new alias an entry in both `tsconfig.json`'s `paths` and `vitest.config.ts`'s `resolve.alias`.** The other tools read `tsconfig.json`, except [`scripts/check-entry-imports/parse.ts`](../../scripts/check-entry-imports/parse.ts), which names `@/` itself.

## Changing this document

The reasons for these layers and the owner's decisions behind them are in [code-layout.meta.md](code-layout.meta.md). Read it only when changing or questioning a rule here.
