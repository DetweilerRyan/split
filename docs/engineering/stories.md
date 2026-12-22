# Stories

A story renders one state of a component in [Storybook](https://storybook.js.org/), so the owner can review it outside the app. Stories are a review tool, not a kind of test: the [tests](testing/README.md) still pin each behaviour. [`.storybook/`](../../.storybook/main.ts) holds the configuration.

## Where a story lives

- **Put a component's stories in `<Component>.stories.tsx`, beside the component,** as tests sit beside theirs.
- **Leave out `title`,** so Storybook names the story from its path.

## Writing one

- **Write a story for each state a person can see:** each variant, long text, and each state [Feedback and states](../user-experience/feedback-and-states.md#states) lists.
- **Give each story realistic data,** in the app's words, as [Wording](../user-experience/wording.md#terms) says.
- **Name a story after the state it shows,** such as `VoucherExpired`. Never export one under a global's name, such as `Error`.
- **Give the component everything its composition root would, as fakes.** A story isn't a root, so it builds what the component needs without naming a global:
  - **Pass a callback as `fn()`** from `storybook/test`.
  - **Build the room's data through its own schemas,** or a `<module>.testing.ts` helper, which stories may import as tests do.
  - **Pass a store or service as a plain fake,** as [Testing conventions](testing/testing-conventions.md#replacing-external-dependencies) says for a test.
  - **Provide each context the root provides through its fake's `wrapper`,** in a decorator.
  - **Provide a fixed locale and time zone with `fakeViewerLocale`'s `wrapper`,** in a decorator. It gives `'en-US'` and `'UTC'` unless told otherwise.
- **Set a component's configuration in the story's args,** as its `config` or a plain prop, so a story can try other values. For a container's slot, set it where the story binds the slot.
- **Bind a container in a component of the story file, as its root binds it,** and make that component the meta's `component`:
  - **Build its store and services in a `useState` initializer,** so each story starts from its own store, and a `play` starts afresh. Take a store over the room from `storeHolding`, in `src/sync/receiptStore.testing.ts`.
  - **Give it the room's data and fakes as args,** never the store or anything holding a `Y.Doc`.
  - **Fill the container's slots with the real components from the module its root takes them from,** never by importing the root.
- **Never mock the repository's own modules,** with `sb.mock`, `vi.mock` or anything else.
- **Name no global in a story.** Pass a fake clock, scheduler or browser API instead. `npm run lint` checks it, as for any file under `app/` or `src/`.
- **Make no request from a story,** as [Tests stay offline](testing/testing-conventions.md#tests-stay-offline) says for tests.
  - **Leave out a story that needs the network.** Say which in the pull request.
  - **Don't add a network mock such as MSW,** or any other package, without the owner's approval, as [dependencies](dependencies.md) says.
- **Expect every story to run with the app's [tap guard](../../src/components/ui/tapGuard.readme.md),** which [`.storybook/preview.ts`](../../.storybook/main.ts) installs as the room's root does. A control that has just appeared or moved takes a tap only after a while.
  - **In a `play`, await `whenTakesTaps(element)` from [`tapGuard.ts`](../../src/components/ui/tapGuard.readme.md#in-a-test) before tapping or hovering such a control, then tap once.**
  - Wrong: turning the guard off for a story, tapping a menu's item right after opening the menu, or tapping again and again until something happens.
- **Give a story a `play` function only when it proves something the render doesn't,** such as an interaction, or a callback being called. Find elements and assert as [Testing conventions](testing/testing-conventions.md#what-a-test-checks) says.

## Running them

- **`npm run storybook`** starts the dev server on port 6006, on every interface, with telemetry off. It reloads as code changes.
- **`npm run build-storybook`** writes a static build to `storybook-static/`, which `.gitignore` lists.
- **A Vercel preview serves the static build too,** at the address [Deployment](deployment.md#storybook-on-previews) gives.
- **Each story is also a test,** in the `storybook` [Vitest project](testing/testing-conventions.md#which-project-a-test-belongs-in). It fails when it throws, its `play` fails, or axe finds a violation.

  | Command                        | What it runs, in Chromium                                                                  |
  | :----------------------------- | :----------------------------------------------------------------------------------------- |
  | `npm run test:stories:changed` | The stories this branch could affect, uncommitted changes included. With none, it says so. |
  | `npm run test:stories`         | Every story, or only the files you name after `--`.                                        |
  - **`npm test` and the Stop hook run no story, so neither catches an axe violation.** The commands above do, and the [definition of done](../../AGENTS.md#definition-of-done) has the first. The [end-to-end tests](testing/end-to-end-testing.md) scan only where a scenario ends.
    - Wrong: reading a passing `npm test` as proof that a component has no axe violation.
  - **Don't run them all in the middle of a change.** While you write a story or change its component, run its file alone: `npm run test:stories -- <file>`.
  - **When a change could break a story it didn't choose, name that story yourself.** It chooses each story that loads a changed file, in any folder. [Its script](../../scripts/story-tests.ts) lists what runs them all.
  - Wrong: running every story for a change that no story loads.

- **Fix an axe violation in the component,** never by changing a story's `parameters.a11y`. Ask the owner before changing a colour for contrast.
- **Expect Storybook to warn that TypeScript 7 is unsupported** on every start and every Vitest run. Don't act on it: the owner rejected TypeScript 6, so Controls stay empty.

## Viewing them

The owner views stories from the Docker Sandbox:

1. **Start the dev server in the sandbox** with `npm run storybook`.
2. **Publish its port on the host** with `sbx port publish splitsmart 6006:6006`. Naming the host port keeps it 6006, so links an agent gives, such as `/ui-review`'s, open on the host.
3. **Open `http://localhost:6006`.** Stories open at a phone's width, 390px. The toolbar's viewport menu switches to a small phone, 320px, or a desktop.

The [sandbox kit](../../.sbx-kits/splitsmart/README.md#start-and-verify) says how publishing works.

## Agents and Storybook

- **Storybook's MCP server is at `http://localhost:6006/mcp`,** only while `npm run storybook` runs. The repository doesn't configure it. To use it from Claude Code, add it to your own local scope:

  ```sh
  claude mcp add --transport http storybook http://localhost:6006/mcp
  ```

- **Follow the project skills `/write-stories`, `/test-stories` and `/ui-review`,** in [`.claude/skills/`](../../.claude/skills/README.md). They're based on Storybook's own, and follow this document. Ignore the MCP server's built-in instructions to run `npx storybook skills … --mcp` instead.

## Changing this document

The reasons for these rules, the configuration's workarounds, and the options not taken are in [stories.meta.md](stories.meta.md). Read it only when changing or questioning a rule here.
