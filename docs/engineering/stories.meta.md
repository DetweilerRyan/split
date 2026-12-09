# Stories: reasons and sources

Why [Stories](stories.md) and the Storybook configuration in [`.storybook/`](../../.storybook/main.ts) are as they are. Read this only when changing or questioning them.

## Storybook, and what was approved

- **Decision:** the owner approved Storybook 11 on [#305](https://github.com/DetweilerRyan/split/issues/305#issuecomment-7561498517) on 2026-12-09, after the research spike's proposal there. Each of these was its own approval: `storybook`, `@storybook/nextjs-vite` and `@storybook/addon-a11y`; `@storybook/addon-mcp`; `@storybook/addon-vitest`; and Storybook's agent skills, as reviewed copies.
- **Not approved:** TypeScript 6 beside TypeScript 7. Storybook reads props through TypeScript 6's compiler API, so Controls and the props table stay empty. Storybook warns about it on every start; turning docgen off doesn't silence the warning, so the default stays.
- **Viewing is from the sandbox only,** through `sbx port publish`. Not taken: Chromatic, a second Vercel project, and a path on the app's own deployment. The spike's proposal on #305 compares them.
- **Not taken as a framework:** `@storybook/nextjs`, which is deprecated and webpack-based; React Cosmos, with one maintainer; Ladle, with no release in 12 months; and a gallery route, which would ship review tooling in the app.

## A story is a composition root

[Code design principles](code-design-principles.md) say only a composition root names a global, and everything below receives what it needs. A story is where a component starts, so it passes fakes as a root passes real services. The spike's `RoomView` story did this, over a `ReceiptStore` on an in-memory `Y.Doc`. So stories name no global, and need no lint exemption. The first stories, on #305, confirmed it.

Storybook's own `write-stories` skill mocks modules with `sb.mock`. That conflicts with [Testing conventions](testing/testing-conventions.md#replacing-external-dependencies)' ban on mocking the repository's own modules, so the rule here bans both.

## The first stories cover presentational components only

On #305, the owner asked for stories of the room view's presentational components first. Containers such as `RoomView` wait for [#299](https://github.com/DetweilerRyan/split/issues/299)'s second pull request, which was migrating their wiring at the time.

## Story tests run in `npm test`

- **Decision:** the `storybook` Vitest project joins `npm test`'s second pass, with `real` and `polyfill`, so it adds no check to the definition of done or to CI. It took about 7 to 10 seconds for the first 34 stories, on 2026-12-09.
- **Coverage off:** a story renders a component without asserting what it does, so its coverage would lower CRAP scores for code no test checks. So the pass has coverage off, `vitest.config.ts` leaves stories out of the coverage report, and `.oxcraprc.json` leaves them out of scoring.
- **Not taken:** a script of its own, which would be one more check for the same `vitest run`.
- **The a11y check is `error`:** an axe violation fails the story's test. A probe story with an unlabelled button failed on axe's `button-name` rule, on 2026-12-09.

## Configuration workarounds

- **The React Compiler.** `@storybook/nextjs-vite` ignores `next.config.ts`'s `reactCompiler: true`. So `viteFinal` adds `@vitejs/plugin-react` with `babel-plugin-react-compiler`, both already installed.
  - **It comes first in the plugin list.** Added last, the framework's own transform turned JSX into calls first. The compiler then skipped every component that calls no hook, such as `AppBar`: the built `AppBar` chunk had no cache checks. Added first, every story chunk had them, on 2026-12-09.
  - **Under Vitest, the plugin runs twice:** once from the root config's plugins, and once from `viteFinal`, which the Vitest addon applies. Compiling twice gives the same output as once, checked on `AppBar.tsx`, so only time is lost.
  - **`react/compiler-runtime` needs an alias under Vitest.** The framework's Vitest aliases map `react` by prefix to Next's own copy of React. The compiler's import then resolved to a path inside `index.js`, and every story failed to load.
- **Telemetry is off twice:** `core.disableTelemetry` in `main.ts`, and `STORYBOOK_DISABLE_TELEMETRY=1` in the scripts, since the boot event fires before the config loads ([docs](https://storybook.js.org/docs/configure/telemetry)). Telemetry goes to `storybook.js.org`, which the kit's network policy doesn't allow. With it off, the spike found no host Storybook needs.
- **Fonts come from `app/fonts.ts`,** which `app/layout.tsx` also reads, so the two can't drift. The owner's browser fetches them, not the sandbox.
- **The Temporal polyfill:** the preview's loader awaits it, as the app does before its own code. Chromium has `Temporal` built in; Safari wasn't checked.

## The MCP server and Claude Code

- **Project-scoped, in `.mcp.json`:** Claude Code reads project MCP servers from there, and `.claude/settings.json` has no place for them. The server exists only while the dev server runs, so a session without it just sees no Storybook tools.
- **Checked on 2026-12-09:** the server listed eight tools, `docs-list` listed every story, and `test-run` passed all 34. The spike's `test-run` had failed with no Vitest project.

## The agent skills

- **Source:** the skills' text ships inside the `storybook` package, MIT licensed, and `npx storybook skills <id>` prints it. The [`storybookjs/skills`](https://github.com/storybookjs/skills) repository's wrappers, at `v11.0.3`, only tell an agent to run that command. GitHub reported no license for that repository on 2026-12-09, so nothing was copied from it.
- **Edited copies, not the automigration:** `npx storybook automigrate skills` runs an unpinned `skills@latest`, and adds a block to `AGENTS.md`. The owner chose reviewed copies on #305.
- **What the edits change:** the skills treated a request to set up Storybook as approval to upgrade it, mocked modules with `sb.mock`, and told an agent to add MSW. Each conflicts with a rule here, so the copies follow [Stories](stories.md) and [dependencies](dependencies.md) instead.
- **Left out:** `component-docs`, since props stay empty under TypeScript 7; and `setup` and `storybook-upgrade`, which install packages.
