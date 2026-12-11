# Code layout: reasons and decisions

Why [code layout](code-layout.md) puts code where it does, where its layers came from, and what was rejected. Read this only when changing or questioning a rule there.

## Decisions

### `src/utils/` holds no business or domain logic

- **The owner, on where a website-link parser should live,** in the session on 2026-11-24, [recorded on #73](https://github.com/DetweilerRyan/split/pull/73#issuecomment-7121733496): "i'd rather that src/utils remain free of business logic and or domain logic. what are some other options for where websiteLink can live?"
- **The folder name was the owner's:** "what about src/domain/receipt/restarantLinks.ts?" The options offered had been a `src/receipt/` folder, beside the component that used it, `src/store/`, or a `src/domain/` or `src/lib/` folder.
- **The lint rule was asked for then:** "yes, and include the lint rule in the issue", which became the issue that set the layers.
- **Reason:** a helper folder that holds business rules hides them from whoever looks for the rules, and lets UI and infrastructure code grow into them.

### `src/domain/` may import `src/utils/` and plain libraries

- **The owner, in the session on 2026-11-24,** [recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7121899237): "domain may also import from utils".
- **Plain libraries such as `zod` stay allowed,** because the domain writes its schemas with zod. What's kept out is UI, Yjs, the sync providers and browser storage, which that issue's layers table names.
- **Which packages each layer keeps out, and why,** is in [dependency direction's sidecar](dependency-direction.meta.md#which-packages-each-override-keeps-out), with the package bans.

### `src/store/` was split, not moved, and renamed `src/sync/`

- **The owner asked:** "maybe store/ needs to be moved into domain??" ([recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7121899237)). The store mixed the receipt's rules with React, Yjs, the providers and browser storage, so its domain parts moved to `src/domain/` and the rest stayed as the sync and persistence layer.
- **"Rename to src/sync/"** was the owner's answer for what remained ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **`src/sync/` may not import `src/services/`.** The issue's layers table names what sync may import as `src/domain/`, `src/utils/` and its packages. Sync used no service when the rule was added, so the rule leaves services out.

### Money formatting is domain logic

- **"Domain, with the money rules":** the whole money module, formatting and currency labels included, moved to a money subject in `src/domain/` ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **Not taken:** splitting formatting and labels out as display code beside the components.

### `src/services/` for code at the edge

- **"New src/services/"** was the owner's answer ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)), for the exchange-rate module, which fetches and caches rates from a service and is neither a business rule nor a helper. The option the owner chose was described there as: the exchange-rate module moves to `src/services/`, which may import `domain/` and `utils/`, but nothing UI or sync.
- **Not taken:** putting it in `src/store/`, or leaving it in `src/utils/`.

### Hooks per concern

The hook rule moved to [React](react.md#hooks), and its reasons to [that document's sidecar](react.meta.md#hooks-per-concern). Where the hooks live is [the next decision](#code-one-route-or-module-uses-lives-beside-it).

### A component or hook apart from what unit tests load

Vitest's `node` environment transforms code as SSR, where `@vitejs/plugin-react` 5.2.0 drops the React Compiler. A file both projects load then has two transforms, and the merged coverage report can't line them up. The compiler compiles components as well as hooks, so the rule names both, and "loads", since coverage counts a module imported indirectly too, as a review found.

- **The case:** one module held a store class, tested in `unit`, and its hook, run by `browser` tests. In Node, the uncompiled copy of the hook counted as uncovered, and `npm run oxcrap` failed on CRAP 30.1.
- **Chosen by the owner** ([recorded](https://github.com/DetweilerRyan/split/pull/213#issuecomment-7319835140)): "keep plain Node and move ReceiptStore into its own module".
- **Not taken:** a custom environment with Node's globals and Vite's `client` transform. It fixed the coverage in a trial, but loaded packages' browser builds in Node.

### Code one route or module uses lives beside it

- **The owner, on [#108](https://github.com/DetweilerRyan/split/pull/108#issuecomment-7138995165),** 2026-11-24: "the new hooks are pretty bespoke to RoomView so i don't like putting them in such a generalized locaion as src/hooks. the folder implies reuse yet these new hooks are not likely to be reused. i'd rather defined them colocated with RoomView until and unless they become more widely used. let's avoid hasty abstractions by isolating and encapsolating early/immature decomposed logic/behaviour locally."
- **In `app/`, beside the route:** "i'd even consider moving RoomView into app/. i'd like to minimize the number of top level code in src/", and then "fully colocated", choosing a private folder inside the route's dynamic-segment folder over one in its parent, which would have avoided brackets in the path.
  - **Why it fits Next.js:** in the App Router only files with special names, such as `page` or `layout`, become routes, and a folder whose name starts with `_` is private, kept out of routing.
  - **One folder per module,** not loose files beside `page.tsx`, so the route's own files stay apart from the module's parts, and no file name can make one a route.
  - **The brackets' cost:** a dynamic segment's folder name, such as `[id]`, is a glob character class, so a tool given the literal path as a glob needs it escaped. The `**` patterns the configs use are unaffected. Checked in the code on 2026-12-11: the property-only mutation run escapes the brackets, and oxCrap's features check that it searches such a folder.
- **The split:** the first pull request moved only the room view and the files it added. The rest moved later, so the open pull requests weren't restacked twice.
- **The rest of the room UI,** with the owner's choices ([recorded](https://github.com/DetweilerRyan/split/issues/112#issuecomment-7140124297)):
  - **"Folder per component with parts":** a private folder for each component with parts, inside the room view's, the rest flat. Chosen over a flat folder, with parts beside their component, and over a folder for every component.
  - **Shared components only the room view used moved into it too:** "move them too but use .gitkeep to keep the componsts and hooks folders around".
  - **A component two routes used went to `src/components/`.** Chosen over a private folder at `app/`'s root.
  - **Global CSS went beside the root layout,** which imports it, as Next puts global CSS.
- **Display code beside its UI** was already a rule, from the layers decision. This one generalises it, so it folds in.
- **The `@/` alias from `app/` into `src/`** was a reversible default, chosen without the owner's input: the relative path from a route's private folder can be four folders up. tsconfig, Vitest and rev-dep already resolved it. Within a folder, imports stay relative, as everywhere else.
- **Not enforced:** nothing stops code outside a private folder importing its parts. rev-dep's rules limit what a folder imports, not who imports from it, and an oxlint pattern would be string matching, which [dependency direction](dependency-direction.meta.md) turned down. Review holds it until there's a second such folder. The owner kept it so when choosing the shared-folders check, which checks only the other direction, [below](#shared-folders-are-checked).

### Shared folders are checked

[`scripts/check-shared-folders.ts`](../../scripts/check-shared-folders.ts), in `npm run lint`, fails a module in `src/components/` or `src/hooks/` that isn't imported from two or more folders. Before it, only review stopped a module one route uses from going there. Asked for in an issue, with the owner's choices [recorded there](https://github.com/DetweilerRyan/split/issues/118#issuecomment-7146409983):

- **A second user is "Another folder":** two importers in one folder count as one user. The other option was any second module, which would let a route's own two components share code through `src/components/`.
- **Imports into a private `_` folder from outside it stay left to review,** as when the room UI moved, so the check doesn't look at them.
- **Tests aren't users,** so a test importing a module doesn't keep it in a shared folder. A test is a file whose name holds `.test.`, as [testing conventions](testing/testing-conventions.md#which-project-a-test-belongs-in) name them. A test helper, whose name holds `.testing.`, counts as a test too, since only tests may import it, as [dependency direction's sidecar](dependency-direction.meta.md#only-vitest-tests-test-helpers-and-stories-import-a-test-helper) records. A story, whose name holds `.stories.`, doesn't count either: it shows a component for review, which doesn't make the component shared ([#305](https://github.com/DetweilerRyan/split/issues/305)). End-to-end test files aren't counted as tests, so one that imported from the two folders would count as a user. Checked in the code on 2026-12-11: none did.

Choices the issue didn't settle:

- **Each file below the two folders is checked,** in any subfolder, except `.gitkeep`, tests, test helpers, and the parts in a private `_` folder there. A component with private parts gets such a folder, by the rule in code layout, and its parts have one user by design. Not taken: checking only the files directly in the two folders, which a plain subfolder would get around.
- **The folder is the importer's own folder,** not its route, so a file directly in `app/` and one in a route's private folder count as two, as the issue expected.
- **rev-dep finds the importers,** one `rev-dep imported-by --file` per module, so imports resolve as [dependency direction](dependency-direction.md)'s rules do: through `@/`, relative paths, type-only imports, re-exports and dynamic `import()`. Reading rev-dep's whole graph instead would be one call, but each call took only about a tenth of a second when the check was written. A rev-dep error fails the check with its output, rather than passing a module it couldn't look at.
- **No sidecar of its own:** the script's reasons are this rule's, so they live here.
- **Its tests:** its unit tests cover which files are checked and what counts as a user, and its real tests run the script with the real rev-dep on throwaway projects. Each failing case was checked to fail with its rule broken: counting one folder as enough, and counting tests.

### Server-only code beside its route

- **Chosen by the owner on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050),** 2026-12-03, for the MCP route's module that creates rooms in Liveblocks: "would it be better to leave the new server side only code in the app/ folder similar to how the RoomView component was moved into app/", then "q9: yes".
- **Why not `src/services/`:** its oxlint override keeps out `@liveblocks/*` and `yjs`, which the module needs. `src/server/` was offered and not taken.
- **The import rule came with it:** only `app/api/` may import `app/api/**`, so code holding a secret can't reach a browser bundle. There is no `server-only` package to mark it instead.
- **Two routes share a private folder of `app/api/`.** A second route needed the secret key too, so the module moved there from the first route's folder. That follows "code that routes or modules in one folder share stays in that folder", and keeps one module importing `@liveblocks/node`.
- **An earlier `src/server/` folder's modules moved beside their routes,** and the folder went. Each guard went to its route's private folder, since one route uses it.
- **The rate limiter and the capped body reader went to a shared private folder, `_request-limits/`,** since both guards use them. The name says what they share: each limits a request, by its rate or its size. Not taken: `_guards/`, which would also suit the guards themselves, and `_http/`, which says nothing about limits.

### The folder rule lives here

- **"New code-layout.md":** a procedure of its own, with an index row and this sidecar, while the import rules stay rows in [dependency direction](dependency-direction.md) ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **Not taken:** only rows in dependency direction. Where code belongs is a question asked before any import is written, and that procedure's "Read when" is about imports.

## Known gaps

- **Some folders under `src/` have no layer.** The layers table didn't place them, and placing them wasn't decided.
- **The UI row has no rule.** UI may import anything above it, so there is nothing to refuse.

## What would reopen this

- **A module that fits no row,** such as a second kind of outside service that the UI or sync must call directly.
- **Sync needing a service,** which its rule refuses.
- **A domain type's sync fields growing** ([types and schemas](types-and-schemas.meta.md#where-a-type-lives)), which would put sync state in a domain type.

## Generic schemas in `src/utils/schemas/`

- **Decided by the owner** in review of a pull request, in the session on 2026-11-25, [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7173455716): "let's move all utilty schemas into utils/schemas folder (i think it's just numberOrZero for now)".
- **What moved:** the one generic zod schema then in `src/utils/`, with its tests.
- **Indexed in READMEs, not listed here,** as the owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/152#discussion_r4700477089): "do away with the precedent here of listing out each of the things contained in src/utils or else the list will become too long. instead: add a src/utils/README.md to index the utilities. also add src/utils/schema/README.md". The owner wrote `schema/`; the folder is `schemas/`, as the owner named it in the first request. Each folder's README lists its files, and code layout's table points to `src/utils/`'s.
- **What didn't, at first:** a schema for text a peer stored stayed in `src/sync/`. Its body is generic, a non-empty string or a fallback, but it was named and documented for values a peer stored in the room's Yjs document, which is the sync layer's. The plan was to move it if another layer needed it.
  - **Moved since,** to `src/utils/schemas/`, when a domain schema came to need it ([decisions](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7317121763)).
