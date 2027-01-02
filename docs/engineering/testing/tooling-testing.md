# Tooling testing

## What this kind of test is

A tooling test checks the repository's own dev tools:

- everything in `scripts/`;
- root tooling config, such as a linter's config file, tested by a sidecar beside it;
- the end-to-end tests' setup: the actors' network blocks, `playwright.config.ts`'s launch arguments, and the modules that build them.

Tooling tests run in the projects below. `npm run test:tooling` runs the two Vitest projects, apart from the app's tests. [Running them](#running-them) says which command to use. `npm run test:e2e` runs `offline` with the end-to-end tests. `npm test` runs none. A tool that's a deep module also has a feature contract, which is a feature test. The subsection [A deep module that's a program](#a-deep-module-thats-a-program) below lists that contract's files.

| Project        | Config                                                                    | File name                                                                                                          | Runs in                            |
| :------------- | :------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------- | :--------------------------------- |
| `tooling-unit` | [`vitest.tooling.config.ts`](../../../vitest.tooling.config.ts)           | every `<module>.test.ts` under `scripts/` that isn't `.real.`, and each `e2e/<module>.test.ts` its `include` lists | Node                               |
| `tooling-real` | [`vitest.tooling-real.config.ts`](../../../vitest.tooling-real.config.ts) | `<module>.real.test.ts`, `<module>.real.property.test.ts`                                                          | Node                               |
| `offline`      | [`playwright.config.ts`](../../../playwright.config.ts)                   | `e2e/<name>.spec.ts` that its own project's `testMatch` names                                                      | Chromium, under `npm run test:e2e` |

A root file's test is tooling when it tests tooling config.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, and so do [feature testing conventions](feature-testing-conventions.md) to a tool's feature contract.

A tooling test can also be another kind of test, such as a real test or a property test. **Follow that kind's document too:** the [testing index](README.md) says which, by its "Read when".

These apply to tooling tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a tool, everything its user gets back: the exit status and each message it prints. Here `runTool(args, files)` is a test helper that runs the tool on files in memory:

  ```ts
  // ✅ Specific: the exit status and the whole message
  expect(runTool(args, files)).toEqual({ status: 1, stdout: [], stderr: [message] });

  // ❌ Vague: it failed somehow
  expect(runTool(args, files).status).not.toBe(0);
  ```

- **Name and place them as [the app's tests](testing-conventions.md#which-project-a-test-belongs-in) are:**
  - a sidecar beside its module, such as `scripts/<tool>.sh` → `scripts/<tool>.real.test.ts`;
  - `.real.` in its name when it runs programs or touches the file system.

- **For the feature contract of [a deep module that's a program](#a-deep-module-thats-a-program),** feature testing conventions apply with these:
  - **Its screenplay is the tool's own, inside its folder,** so the tool imports nothing from outside it. A [dependency-direction](../dependency-direction.md) rule can enforce that.
    - **The actor's abilities** are a throwaway project folder and running programs in it: the tool, and any the developer runs first, such as their tests. Neither a browser nor an MCP session is one of its abilities.
    - **The fixtures take no `browser` or `page`,** so Playwright never starts one.
  - **Run the program as a process, by its path,** as a developer would, and assert its exit status and the exact text it prints. Put a message longer than a step allows, or one holding double quotes, in a DocString.
  - **A scenario covers what the program as a whole does with its arguments and files.**
  - **Use the tool's own words.** The tool's `.gplintrc` bans its module and function names, and how the test runs the program, instead of the app's words.

## Rules of its own

### When to write one

[What a test checks](testing-conventions.md#what-a-test-checks) in testing conventions says when a function is worth testing on its own.

### Writing one

- **List a root file's tooling test** in `include` in `vitest.tooling-real.config.ts`, and in `ignored` in `vitest.config.ts`. A test of root config that guards the app's compiler setup stays an app test.
  - **Add the test to the stop hook's `TOOLING`** in [`scripts/stop-hook/select.ts`](../../../scripts/stop-hook/select.ts).
  - **Name the config it tests in [`scripts/tooling-tests.ts`](../../../scripts/tooling-tests.ts),** as [Running them](#running-them) says.
- **Write a test of the end-to-end tests' setup that needs no browser as `e2e/<module>.test.ts`,** beside its module. Wire it in:
  - list it in `include` in `vitest.tooling.config.ts`, and in `ignored` in `vitest.config.ts`;
  - add the test and its module to the stop hook's `TOOLING`;
  - name each other file the module reads in `scripts/tooling-tests.ts`, as [Running them](#running-them) says.
- **Write a test of the end-to-end tests' setup that needs the browser as a Playwright test,** in a project of its own, as the `offline` row in [the table above](#what-this-kind-of-test-is) shows.
  - **Name it for what it checks, not after one module,** since it covers several files. It's the exception to tooling tests' naming: it's no sidecar, and has no `.real.`, since it's a Playwright test, not a Vitest one.
- **`e2e/offline.spec.ts` checks the actors' network blocks.**
  - **It fails** when an actor's browser reaches a server other than the app and the dev server. It also fails when a way it tries stops reaching that server from an unblocked browser.
  - **When a page gains a way to reach a server, or a block changes,** add a probe for it there.
- **Tooling tests in Vitest get no React Compiler and no `@` alias,** so they can't import app code. The `offline` project runs in Playwright, which reads `tsconfig.json`'s `paths`, and drives the end-to-end actors.
- **List [`git-environment.setup.ts`](../../../scripts/git-environment.setup.ts) in `setupFiles` in every Vitest config that runs tooling tests.** It keeps a git hook's `GIT_DIR` from sending a test's git commands to the real checkout.
  - Wrong: a new config whose tests run git, with only `property-soak.setup.ts`.
  - **Clear the variables in the test itself when Playwright runs it and it starts git.** Playwright reads no Vitest setup file, so a tool's features don't get this one.
  - **Set a `GIT_*` variable a test needs inside the test.** One set outside it never arrives.
- **Give a program a test starts what it would otherwise take from the machine.** A CI runner differs from yours, so the test can pass for you and fail there.
  - **Give git a name and email,** with `-c user.name=… -c user.email=…`, for anything that writes a commit: a commit, a merge or a rebase. A runner has none.
  - **Set `FORCE_COLOR: '0'` and `NO_COLOR: '1'` when the test reads what the program prints.** Some programs colour their output on GitHub, and the colour codes split the text.
- **Only `tooling-unit` collects coverage,** of oxCrap's code, into `coverage-tooling/`, for [its CRAP score](crap-testing-practices.md). `tooling-real` collects none.

### A deep module that's a program

This subsection holds the layout and wiring of a deep module whose interface is a program. How its features apply feature testing conventions is under [How the conventions apply](#how-the-conventions-apply).

| Path                                               | Holds                                                 |
| :------------------------------------------------- | :---------------------------------------------------- |
| `scripts/<tool>/features/<topic>.feature`          | Scenarios, in the words of a developer using the tool |
| `scripts/<tool>/features/steps/<concept>.steps.ts` | Step definitions                                      |
| `scripts/<tool>/features/screenplay/`              | The tool's own cast, actor, tasks and questions       |
| `scripts/<tool>/features/playwright.config.ts`     | Its playwright-bdd config, with no browser            |
| `scripts/<tool>/features/.gplintrc`                | Its gplint rules                                      |

- **Wire a new tool's features into `package.json`:**
  - its config, in `test:tooling`;
  - `gplint -c <its .gplintrc> <its folder>`, and `-c <its config>` for `check-unused-steps.ts`, in `lint`;
  - its folder, in `format` and `format:check`.

### Running them

The [definition of done](../../../AGENTS.md#definition-of-done) runs the first of these commands:

| Command                        | What it runs                                                                                                                                                            |
| :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:tooling:changed` | `npm run test:tooling`, then `npm run oxcrap:tooling`, when this branch changes a path they depend on, uncommitted changes included. Otherwise neither, and it says so. |
| `npm run test:tooling`         | Every tooling test in the two Vitest projects, then oxCrap's features.                                                                                                  |

- **The first runs every tooling test or none.** [Its script](../../../scripts/tooling-tests.ts) lists the paths they depend on. A change to a listed file, or to any file in a listed folder, runs them all. So does a change to a file that one of its `shared` files loads.
  - Wrong: `npm run test:tooling` as the definition of done's check of a change to the app's code alone.
- **When a tooling test starts reading a file outside those paths, name the file in the script's `sharedPaths`,** in the same pull request. A test reads a file when it imports it, runs it as its subject, or checks that it exists.
  - **Name it in `shared` when a change to what it loads counts too,** such as a module that a tooling test runs, which breaks with any file it imports.
  - **A path in the stop hook's `TOOLING` needs no entry of its own.** The script takes that list whole.
  - **Nor does a path read only because the motion tests', stories' or service tests' script names it.** The script takes those lists too.
  - **Give a path that a tooling test reads for itself an entry of its own, even when one of those scripts names it.** The entry then outlasts the other script's.
- **When the command runs none for a change that could alter what a tooling test checks, run `npm run test:tooling` yourself.** Then name the path in the script.

Each push to `main` runs every one, as [CI](../ci.md#updating-what-ci-runs) says.

### When one fails

In testing conventions, [Fixing a bug](testing-conventions.md#fixing-a-bug) applies as written. In feature testing conventions, [Steps and the Screenplay](feature-testing-conventions.md#steps-and-the-screenplay) says what fails, and what to do, for each of these:

- a step with no definition;
- a step that two definitions match;
- a step definition no feature uses.

`e2e/offline.spec.ts` needs `127.0.0.2` on this machine's loopback, which Linux has and macOS hasn't. If it fails with "This machine has no 127.0.0.2", run it in the sandbox, where `npm run test:e2e` runs, as the [dev container README](../../../.devcontainer/README.md#what-runs-where) says. On macOS, you can add the address instead:

```bash
sudo ifconfig lo0 alias 127.0.0.2 up
```

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [tooling-testing.meta.md](tooling-testing.meta.md). Read it only when changing or questioning a rule here.
