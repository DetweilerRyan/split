# Tooling testing: reasons and sources

Why the rules in [tooling testing](tooling-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

Piloted on oxCrap in [#65](https://github.com/DetweilerRyan/split/issues/65), which the owner raised while reviewing #64. These are the owner's decisions, from [the issue](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227):

- **The tooling tests run apart from the app's,** with one command, `npm run test:tooling`, which also runs oxCrap's features. That's one row in the definition of done and one CI step.
- **They have a separate config file,** `vitest.tooling.config.ts`, with no React Compiler or `@` alias. Its coverage is of oxCrap alone, into `coverage-tooling/`, as [tooling testing](tooling-testing.md) says.
- **The Stop hook watches tooling too:** "Yes, watch scripts/ too".
- **The pull request proposes the rule,** and merging it adopts the rule: "each pull request writes the convention it pilots into `testing-conventions.md`", then the only testing document.

**Why apart:**

- Most changes never touch dev-only scripts, yet `npm test` ran their tests. On 2026-11-23 they were 145 of the 224 tests.
- Taking them out cut `npm test` from 9.8 s to 3.5 s on the sandbox. `npm run test:tooling` takes 12.1 s, 2.8 s of it the features.
- The CRAP check's coverage run scores only `src/` and `app/`, so it no longer runs tests for code it never scores.

Why a deep module's contract is tested with features, and the oxCrap pilot that measured it, moved with the rules to [feature testing conventions' sidecar](feature-testing-conventions.meta.md#feature-contracts).

**Options not taken:**

- **Sharing `e2e/screenplay`:** oxCrap imports nothing from outside its folder, and the e2e cast is built around a browser.
  - **What the two share instead:** an actor's memory, `remember`, `recall` and `has`, in oxCrap's [`features/screenplay/notes.ts`](../../../scripts/oxcrap/features/screenplay/notes.ts), which `e2e/screenplay/actor.ts` imports. It goes that way round because oxCrap may import nothing from outside its folder. Neither imports the other's tasks or questions. A jscpd trial found the two actors' copies alike ([#358](https://github.com/DetweilerRyan/split/issues/358)). If oxCrap is lifted out, the e2e actor takes back its own copy.
- **Steps beside the features, with no `steps/` folder,** as first built: the oxlint rule then banned every `../` import in oxCrap's folder. With rev-dep checking where imports land ([dependency direction](../dependency-direction.meta.md)), the layout matches `e2e/` ([feedback](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7104488494)).
- **Running the features from the root `playwright.config.ts`:** that config starts the app's servers, and `npm run test:e2e` is the app's.
- **Two commands,** `test:tooling` and `test:contracts`: the owner chose one.
- **Tooling projects in `vitest.config.ts`:** they would run through the app's React Compiler, coverage and alias.

**What would reopen this:** the features growing slow enough to delay the hook, or the first deep module used through code, which needs its own layout and runner.

## The end-to-end setup's test

- **`e2e/offline.spec.ts` is a tooling test,** of the end-to-end tests' setup: `playwright.config.ts`'s browser flags and the actors' network blocks. On #251 the session asked: "Should #251's offline spec be documented as a tooling test that runs in the Playwright end-to-end project (recommended), rather than as a new kind of end-to-end file?" The owner answered "yes, document it as a tooling test" ([question](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7506538852), [answer](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315)).
  - **Running it with the end-to-end tests** departs from #65's decision, above, that the tooling tests run apart from the app's, with one command. `npm run test:tooling` doesn't run it.
  - **Running it in `Definition of done`** is an exception to the owner's #203 rule that no tooling test runs there ([CI's sidecar](../ci.meta.md)). The question didn't name that rule; the owner has been told and can overrule it.
- **Why not an end-to-end test:** it checks the harness, not a journey a person takes, so it doesn't fit end-to-end testing's definition. That definition stays as it is.
- **Why it runs under `npm run test:e2e`, not Vitest:** it needs the real browser, the actors and the running app, which the end-to-end run already starts. That run happens on every pull request, while CI's `Tooling tests` job skips when no tooling path changed.
- **Why `.spec.ts`, not `.test.ts`:** the app's `unit` project in `vitest.config.ts` includes every `**/*.test.ts` outside its ignored list. An `e2e/<name>.test.ts` not in that list would run in `npm test` too. A Playwright test there fails without Playwright's runner. `.spec.ts` keeps a browser test out with no list to keep. A browser-free `e2e/<module>.test.ts` is a Vitest test, so it's listed in `ignored` instead. The round 3 review of #251 asked for the naming to be written down.
- **Why the `@` alias rule leaves it out:** Playwright reads `tsconfig.json`'s `paths`, so a Playwright test could import app code. The check imports only the actors, whose modules, `e2e/screenplay/actor.ts` and `e2e/screenplay/mcp.ts`, take only types from `src/`, with `import type`. No app code runs in the test's process. The round 15 review of #251 found the gap.
- **`e2e/thisMachine.test.ts` is a plain unit test,** of the module that builds the routes' hosts and Chromium's resolver rules. So it runs in `tooling-unit`, ignored by `vitest.config.ts`, and is in CI's tooling path filter and the stop hook's `TOOLING`.
- **No new kind of test:** the owner chose a tooling test over a new kind of end-to-end file. Classing it with root tooling config, and then naming the end-to-end setup as tooling's third scope, was the session's reading, not the owner's words.
- **Its reasons and measurements** live with the blocks it checks, in [end-to-end testing's sidecar](end-to-end-testing.meta.md).

## Other kinds' documents

- **A tooling test follows every other kind's document that applies to it,** such as real testing's or property testing's. The owner asked for it in a Claude Code session on 2026-12-01: "can you make sure that the tool testing doc does not exclude the reading of the other test documentation".
- **Why it needed saying:** this document names only the two conventions documents, so it could read as the whole list.
- **It points to the testing index, not to each kind,** because the index lets a kind's document point only to conventions and practices documents.
- **Real testing's index row used to exclude tooling tests.** [Its sidecar](real-testing.meta.md#covering-the-toolings-real-tests) records that change.

## Running the developer's tests

- **An actor may run programs other than the tool,** such as the developer's test runner. It was "running the program" until [#206](https://github.com/DetweilerRyan/split/issues/206).
- **The owner approved it** on [#249](https://github.com/DetweilerRyan/split/pull/249), on 2026-12-08: "i approve the open question on 249" ([recorded](https://github.com/DetweilerRyan/split/pull/249#issuecomment-7505435550)).
- **Why:** #206 asked for a scenario that scores a file from a real coverage report. A report the screenplay makes up can't show what a real test run writes, such as the columns a coverage tool counts.
- **What it costs:** that scenario runs the installed Vitest, found as Node finds a package, in about 0.4 s.
  - **A tool lifted out of this repository needs Vitest and `@vitest/coverage-v8` installed.** Vitest loads its coverage provider as a separate package.
  - **oxCrap's unit tests need both already,** since their run collects v8 coverage for oxCrap's own CRAP score.
- **Option not taken:** a report recorded from one Vitest run and kept as a file. It's faster, but it can't notice when a new Vitest version writes a different report.
