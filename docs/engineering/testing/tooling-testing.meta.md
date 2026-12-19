# Tooling testing: reasons and sources

Why the rules in [tooling testing](tooling-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

Piloted on oxCrap in [#65](https://github.com/DetweilerRyan/split/issues/65), which the owner raised while reviewing #64. These are the owner's decisions, from [the issue](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227), as built on 2026-11-23:

- **The tooling tests run apart from the app's,** with one command, `npm run test:tooling`, which also runs oxCrap's features. That's one row in the definition of done and one CI step.
- **They have a separate config file,** `vitest.tooling.config.ts`, with no React Compiler or `@` alias. Its coverage is of oxCrap alone, into `coverage-tooling/`, as [tooling testing](tooling-testing.md) says.
- **The Stop hook watches tooling too:** "Yes, watch scripts/ too".
- **The pull request proposes the rule,** and merging it adopts the rule: "each pull request writes the convention it pilots into `testing-conventions.md`", then the only testing document.

**Why apart:**

- Most changes never touch dev-only scripts, yet `npm test` ran their tests. On 2026-11-23 they were 145 of the 224 tests.
- Taking them out on 2026-11-23 cut `npm test` from 9.8 s to 3.5 s on the sandbox. `npm run test:tooling` took 12.1 s, 2.8 s of it the features.
- On 2026-11-23, the CRAP check's coverage run scored only `src/` and `app/`, so it no longer ran tests for code it never scored.

Why a deep module's contract is tested with features, and the oxCrap pilot that measured it, moved with the rules to [feature testing conventions' sidecar](feature-testing-conventions.meta.md#feature-contracts).

**Options not taken,** with the code as it stood on 2026-11-23:

- **Sharing `e2e/screenplay`:** oxCrap imported nothing from outside its folder, and the e2e cast was built around a browser.
- **Steps beside the features, with no `steps/` folder,** as first built: the oxlint rule then banned every `../` import in oxCrap's folder. With rev-dep checking where imports land ([dependency direction](../dependency-direction.meta.md)), the layout matched `e2e/` ([feedback](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7104488494)).
- **Running the features from the root `playwright.config.ts`:** that config started the app's servers, and `npm run test:e2e` was the app's.
- **Two commands,** `test:tooling` and `test:contracts`: the owner chose one.
- **Tooling projects in `vitest.config.ts`:** they would run through the app's React Compiler, coverage and alias.

**What would reopen this:** the features growing slow enough to delay the hook, or the first deep module used through code, which needs its own layout and runner.

## The end-to-end setup's test

- **`e2e/offline.spec.ts` is a tooling test,** of the end-to-end tests' setup: on 2026-12-08, `playwright.config.ts`'s browser flags and the actors' network blocks. On #251, the session asked: "Should #251's offline spec be documented as a tooling test that runs in the Playwright end-to-end project (recommended), rather than as a new kind of end-to-end file?" The owner answered "yes, document it as a tooling test" ([question](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7506538852), [answer](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315)).
  - **Running it with the end-to-end tests** departs from #65's decision, above, that the tooling tests run apart from the app's, with one command. On 2026-12-08, `npm run test:tooling` didn't run it.
  - **Running it in `Definition of done`** was, on 2026-12-08, an exception to the owner's #203 rule that no tooling test runs there ([CI's sidecar](../ci.meta.md)). The question didn't name that rule; the owner has been told and can overrule it.
- **Why not an end-to-end test:** it checks the harness, not a journey a person takes, so it doesn't fit end-to-end testing's definition. That definition stays as it is.
- **Why it runs under `npm run test:e2e`, not Vitest:** it needs the real browser, the actors and the running app. On 2026-12-08, the end-to-end run already started them, on every pull request, while CI's `Tooling tests` job skipped when no tooling path changed.
- **Why `.spec.ts`, not `.test.ts`:** on 2026-12-08, the app's `unit` project in `vitest.config.ts` included every `**/*.test.ts` outside its ignored list. An `e2e/<name>.test.ts` not in that list would run in `npm test` too. A Playwright test there fails without Playwright's runner. `.spec.ts` keeps a browser test out with no list to keep. A browser-free `e2e/<module>.test.ts` is a Vitest test, so on that date one was listed in `ignored` instead. The third review of #251 asked for the naming to be written down.
- **Why the `@` alias rule leaves it out:** Playwright reads `tsconfig.json`'s `paths`, so a Playwright test could import app code. On 2026-12-11, the check imported only the actors. The fifteenth review of #251 found the gap.
  - Checked in the code on 2026-12-11: the actors' modules, `e2e/screenplay/actor.ts` and `e2e/screenplay/mcp.ts`, took only types from `src/`, with `import type`. So no app code ran in the test's process.
- **A test of the setup's modules that needs no browser is a plain unit test.** On 2026-12-08, `e2e/thisMachine.test.ts` tested the module that builds the routes' hosts and Chromium's resolver rules. So it ran in `tooling-unit`, ignored by `vitest.config.ts`, and was in CI's tooling path filter and the stop hook's `TOOLING`.
- **No new kind of test:** the owner chose a tooling test over a new kind of end-to-end file. Classing it with root tooling config, and then naming the end-to-end setup as tooling's third scope, was the session's reading, not the owner's words.
- **Its reasons and measurements** live with the blocks it checks, in [end-to-end testing's sidecar](end-to-end-testing.meta.md).

## Inherited `GIT_*` variables

[#490](https://github.com/DetweilerRyan/split/issues/490), from the review of [#488](https://github.com/DetweilerRyan/split/pull/488), which had fixed it for the Stop hook's mutation runs only. Everything below is as of 2026-12-19.

- **What went wrong:** git takes `GIT_DIR` and `GIT_INDEX_FILE` over the folder it runs in. In a throwaway clone with `GIT_DIR` set, the real tests switched the clone to a new branch, moved its own branch, created an `origin/main`, replaced its index and left the Stop hook's records there. With `GIT_INDEX_FILE` alone, they replaced the index. #488's last round also saw the config change.
- **Which tests run git,** from a run with a `git` on the `PATH` that logged each command: the Stop hook's, `prepare-dependencies.real.test.ts`, `test-flaky.real.test.ts`, and `check-entry-imports.real.test.ts`, whose `next analyze` starts it. The unit tests and oxCrap's features started none, so the features' Playwright config has no such setup.
- **A setup file, not each test's own `env`:** it reaches every test, and each program a test starts, without the test's author knowing the rule.
- **Every `GIT_*` variable, not a list:** #488's rule, moved here. A list would have to follow git's.
- **The mutation config runs its setup files in order,** since `mutation.setup.ts` sets `GIT_CEILING_DIRECTORIES`, which the clearing would delete. Vitest runs setup files side by side by default. rev-dep refuses one setup file importing another.
- **The unit config has it too,** though no unit test starts git, so the first that does is covered.

## Other kinds' documents

- **A tooling test follows every other kind's document that applies to it,** such as real testing's or property testing's. The owner asked for it in a Claude Code session on 2026-12-01: "can you make sure that the tool testing doc does not exclude the reading of the other test documentation".
- **Why it needed saying:** this document names only the two conventions documents, so it could read as the whole list.
- **It points to the testing index, not to each kind,** because the index lets a kind's document point only to conventions and practices documents.
- **Real testing's index row used to exclude tooling tests.** [Its sidecar](real-testing.meta.md#covering-the-toolings-real-tests) records that change.

## Running the developer's tests

- **An actor may run programs other than the tool,** such as the developer's test runner. It was "running the program" until [#206](https://github.com/DetweilerRyan/split/issues/206).
- **The owner approved it** on [#249](https://github.com/DetweilerRyan/split/pull/249), on 2026-12-08: "i approve the open question on 249" ([recorded](https://github.com/DetweilerRyan/split/pull/249#issuecomment-7505435550)).
- **Why:** #206 asked for a scenario that scores a file from a real coverage report. A report the screenplay makes up can't show what a real test run writes, such as the columns a coverage tool counts.
- **What it costs:** on 2026-12-08, that scenario ran the installed Vitest, found as Node finds a package, in about 0.4 s.
  - **A tool lifted out of this repository needed Vitest and `@vitest/coverage-v8` installed** on 2026-12-08. Vitest loads its coverage provider as a separate package.
  - **oxCrap's unit tests needed both already** on 2026-12-08, since their run collected v8 coverage for oxCrap's own CRAP score.
- **Option not taken:** a report recorded from one Vitest run and kept as a file. It's faster, but it can't notice when a new Vitest version writes a different report.
