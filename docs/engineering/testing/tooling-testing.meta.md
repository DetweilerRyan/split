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

## Run only for a change that could affect them

- **The definition of done runs the tooling tests only for a branch that changes a path they depend on.** They check the repository's own tools, which a change to the app's code can't break, and they were its longest check.
  - **What it saves:** on 2027-01-02, in the sandbox, `npm run test:tooling` took 66 s of the definition of done's 193 s, a third. The unit tests took 4 s of that, the real tests 59 s and oxCrap's features 3 s. **(evidence)**
  - **How often:** of the 60 pull requests merged last by 2027-01-01, 22 changed no such path, by the files GitHub lists for each. **(evidence)**
  - **A branch of Markdown alone runs none, whichever path it changes.** The definition of done doesn't run the command for one. On 2027-01-02 the script ran every test for a document under `scripts/`, and one test read one. [The definition of done's sidecar](../../../AGENTS.meta.md#a-change-to-markdown-alone) has the reasons.
  - **Cost:** a change that breaks a tooling test through a path the script doesn't name passes the definition of done. The next push to `main` finds it, after the merge.
- **Every tooling test or none, by a list of paths.** A real test runs its module as a program, and reads files it never imports. So what a test loads can't say which tests a change needs. [The motion tests](motion-testing.meta.md#run-only-for-a-change-that-could-affect-them), the stories and the service tests are chosen by what each loads.
  - **Option not taken: each test that loads a changed file, or is named for it.** The stop hook runs those at each stop. The definition of done is what checks a tool's change against every other tool's tests.
- **The command runs oxCrap's score of itself after the tests, and the definition of done's CRAP row scores the app alone.** The score reads the coverage report the tooling's unit tests write. [oxCrap's sidecar](../../../scripts/oxcrap/oxcrap.meta.md#oxcrap-scores-itself) has the reasons, and the two options not taken.
- **The paths are written once, in the script.** CI's `Tooling tests` job had a list of its own, in a shell step. On 2027-01-01 that list named `oxlintrc.real.test.ts`, and the stop hook's `TOOLING` didn't. **(evidence)**
  - **The script takes the stop hook's `TOOLING` whole.** That list is the tooling's own files, which a stop lints and tests file by file.
  - **The stop hook's list stays the shorter one.** The script's other paths are files a tooling test reads without owning. A stop that changes one has no tooling test to name for it. On 2027-01-02 they were 15 paths, and the hook's `APP` watched 11. They were the lockfile, CI's workflow, the app's and Storybook's config, two test setup files, and the app's stylesheet, scheduler and currency table.
  - **The script takes the paths the other three suites' scripts name.** A real test of each checks that every path it names exists. Of the 38 pull requests above that changed a path, two changed only one of these.
  - **A path counts for itself, not for what it loads,** unlike those suites' `shared` files, so the script's own `shared` is empty. On 2027-01-02, `next.config.ts` loaded `src/env.ts`, which no tooling test read.
    - **Why:** [real testing](real-testing.md#test-data) has a test give its subject a fixture, so no tooling test should fail with the app's code.
    - **Option not taken: an app test as a tooling test's data, named in `shared` and followed through its imports.** A change to that test, or to a file it loads, can then fail a tooling test it has nothing to do with ([#557](https://github.com/DetweilerRyan/split/issues/557)).
    - **Reopen when:** a tooling test's subject loads a file outside the named paths.
  - **A path that a tooling test reads for itself has an entry of its own, though another suite's script names it.** On 2027-01-02, `typecheck.real` read `tsconfig.json`, which the motion tests' script named for a reason of its own.
    - **Cost:** while the other script names the path, no test fails without that entry.
  - **Any change to `package-lock.json` runs them all,** where the other suites list packages. The tooling tests run most of the tools the repository installs.
  - **A real test checks that the script names every test file the two Vitest configs run.** Nothing checks the other files a test reads.
- **What it misses:** each of these can change what a tooling test sees, and runs none.
  - **A file a tooling test reads that the script doesn't name.** A list kept by hand falls behind: on 2027-01-02, CI's had missed the app's `.oxcraprc.json`, and an app test that `vitest.config.real` then ran. **(evidence)**
  - **A new test in the app.** On 2027-01-02, `motion-tests.real`, `story-tests.real` and `service-tests.real` each compared the app's tests of their kind with those Vitest lists.
  - **Node's own version, and the machine's programs,** such as git and Docker.
- **Each push to `main` runs every one,** which catches what the list misses, and what a change to Markdown alone breaks. [CI's sidecar](../ci.meta.md#the-toolings-real-tests-in-their-own-job) says what a pull request's run does.
- **Reopen when:** a break reaches `main` that naming a path couldn't have caught, or the tooling tests take too little time to matter.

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
