# CI: reasons and sources

Why the rules in [CI](ci.md) are as they are, what was measured, and what was rejected. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

## Decisions

- **CI exists, and a failing run blocked merging until #329, on 2026-12-10.** Proposed in [#45](https://github.com/DetweilerRyan/split/issues/45). The owner approved the three dependencies and chose to block merging in the session on 2026-11-21, [recorded on #45](https://github.com/DetweilerRyan/split/issues/45#issuecomment-7056855615). Before this, `AGENTS.md` said "The repository has no CI, so nothing runs them for you".
- **The ruleset targets only `main`** (the default branch). The owner asked whether to target all branches; the check gates merges into `main`, where all work lands, and a ruleset on feature branches could get in the way of pushing and rebasing them. Set up by the owner on 2026-11-21 as `guard on main branch`, which also requires a pull request, linear history and rebase merges, and blocks force-pushes and deletion.
- **CI is optional on pull requests, and a failing run no longer blocks merging,** since the owner's alpha decisions of 2026-12-10, on [#329](https://github.com/DetweilerRyan/split/issues/329). The owner is the only user and wants to move faster. The definition of done's local run is the requirement, and agents still run all twelve checks before marking a pull request ready.
  - **The ruleset:** at the owner's request, the session removed `guard on main`'s required status checks through the API on 2026-12-10. That also dropped the rule that a branch be up to date with `main`, which belonged to the status checks rule. Linear history, rebase merges, a required pull request, and the bans on force-pushes and deletion stay.
  - **The triggers,** on 2026-12-10: pushes to `main`, `workflow_dispatch`, and a pull request with the `ci` label. The label was created for #329, described as "Run CI on this pull request".
  - **A job-level `if`, not a workflow-level filter.** GitHub Actions has no trigger filter on labels, so the workflow starts on every `opened`, `reopened`, `synchronize` and `labeled` event, and on 2026-12-10 each job checked the label with `contains(github.event.pull_request.labels.*.name, 'ci')`. Without the label, the run then reported each job as skipped.
  - **From 2026-12-10, `labeled` with any label reran CI** while `ci` was on. Checking `github.event.label.name` would skip that rerun, but the `concurrency` group would cancel a run already in progress and leave no result. A spare run costs less.
  - **`unlabeled` wasn't a trigger on 2026-12-10.** Removing the label left the last run's results in place.
  - **What would reopen it:** users other than the owner, more contributors than the owner's agents, or a broken `main` that a required check would have stopped.
- **Approved dependencies:** `actions/checkout`, `actions/setup-node` and the `mcr.microsoft.com/playwright` image, each in the role #45 lists.

## Cost

- **Free while the repository is public.** GitHub's [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) lists public repositories as the first case where "the use of standard GitHub-hosted runners is free". Checked on 2026-11-21.
- **If the repository goes private,** GitHub Free includes $12 of runner time a month, and usage without a payment method is blocked rather than charged, per the same page.
- **Larger runners** are billed even on public repositories, so the procedure rules them out.

## Speed

The owner asked for a fast run ("3 to 5 minutes is way too long for a small repo like this").

- **The checks are fast; setup is not.** In the sandbox (16 cores) on 2026-11-21: lint 0.2 s, formatting 0.1 s, types 0.2 s, tests 2.5 s, build without a cache 4.3 s.
- **The first run on GitHub** ([run 44863104339](https://github.com/DetweilerRyan/split/actions/runs/44863104339), 2026-11-21, empty npm cache) took 62 s from job start to end:

  | Step                                                 | Time |
  | :--------------------------------------------------- | ---: |
  | Set up job                                           |  2 s |
  | Initialize containers (pulling the Playwright image) | 21 s |
  | Checkout                                             |  3 s |
  | Set up Node 26, with the npm cache                   |  4 s |
  | `npm ci`                                             |  6 s |
  | Lint, formatting, types                              |  1 s |
  | Tests (83)                                           |  6 s |
  | Production build                                     |  8 s |
  | Post steps (saving the npm cache) and cleanup        |  4 s |

- **The second run** ([run 44863276153](https://github.com/DetweilerRyan/split/actions/runs/44863276153), 2026-11-21), with the npm cache restored, also took 62 s: the cache made Node setup slower (6 s) and didn't shorten `npm ci` (9 s), and the container still took 23 s. Run-to-run variation of a few seconds is normal.
- **The third run** ([run 44948887831](https://github.com/DetweilerRyan/split/actions/runs/44948887831), PR #51, 2026-11-21, npm cache restored) took 58 s. The checks ran one after another for about 20 s: lint, formatting and types 1.4 s, tests 7.9 s, build 9.9 s. `oxlint` reported 4 threads on the runner. The step-by-step table is in [#52](https://github.com/DetweilerRyan/split/issues/52).
- **The container image,** from 2026-11-21, saved downloading Chromium and its system libraries on each run. Pulling it was the largest step that day.
- **The Storybook build,** with 50 stories, took 12 s on [run 48386034554](https://github.com/DetweilerRyan/split/actions/runs/48386034554), 2026-12-09.

### Tried in [#52](https://github.com/DetweilerRyan/split/issues/52), not taken

#52 proposed three changes to cut 10 to 13 s: run the five checks at the same time in one step, drop `cache: npm`, and run `npm ci --no-audit --no-fund`. All three were tried in [PR #53](https://github.com/DetweilerRyan/split/pull/53) and none saved measurable time, so the owner chose on 2026-11-21 to keep `ci.yml` as it was and record the results here, since the app may be too small to gain much from tuning CI yet.

- **Measured in CI,** with all three changes made on #53's branch, which merged as commit 7f9f40e. Three attempts of [run 44955290713](https://github.com/DetweilerRyan/split/actions/runs/44955290713), against the three runs above:

  | Step                  | Before (3 runs) | All three changes (3 attempts) |
  | :-------------------- | --------------: | -----------------------------: |
  | Total                 |    62, 62, 58 s |                   64, 58, 60 s |
  | Initialize containers |    21, 23, 20 s |                   24, 27, 22 s |
  | Set up Node 26        |       4, 6, 6 s |                      5, 4, 5 s |
  | `npm ci`              |     6, 9, 9.3 s |                    11, 7, 11 s |
  | The checks            |     15, –, 19 s |                   19, 13, 17 s |

  The second run's log has no per-check times, so it has no figure for the checks. Run-to-run variation in the container step (7 s) and `npm ci` (5 s) is larger than any of the three changes could save.

- **Running the checks together.** Each check's output went to its own log, printed afterwards in a `::group::` named for the check, with an `::error::` annotation for each failure. Run together in CI, tests took 9.3 to 14.0 s (7.9 s alone) and the build 11.8 to 17.3 s (9.9 s alone). The 4 threads `oxlint` reports behave like about 2 cores, so the checks mostly took turns. Locally, limited to 4 cores (`taskset -c 0-3`), they went from 11.8–12.4 s to 10.2–10.5 s. Reopen if the checks grow long enough that the runner's cores sit idle while one of them runs.
- **Types beside Production build would almost always work, if it is tried again.** On 2026-11-21, `tsconfig.json` included `next-env.d.ts` and `.next/types/**/*.ts`, which `next build` writes. Measured locally on 4 cores from a clean state on 2026-11-21: `next build` writes the four `.next/types/` files within about 10 ms, 2.5 s into a 7 s build, and `next-env.d.ts` about 5 s in. It doesn't write `tsconfig.tsbuildinfo`. From a clean state `tsc` checks none of these files, so CI didn't type-check them; after a build it checks all five, and they pass. With `tsc` started at 13 offsets from 0 to 6 s into the build, three times each, all 39 trials passed. The only failure would be `tsc` reading a file in the 10 ms it is half-written. #53 ran Types before Production build, for a result that doesn't depend on timing, at a cost of at most 0.7 s.
- **Limiting Vitest's workers did nothing.** Locally on 4 cores, running all checks together, three runs each: `--maxWorkers=2` left the total at 10.2–10.3 s. `--maxWorkers=1` sped the build to 8.7–8.9 s but slowed tests to 9.9–10.5 s, for 9.9–10.5 s in total. No test took 1 s in any run, against Vitest's default limit of 5 s.
- **Dropping the npm cache.** `npm ci` deletes `node_modules` and unpacks every package again, so a restored cache never made it faster: 6 s with the cache empty, 9 s and 9.3 s restored. Without the cache it took 7 to 11 s, which may be the registry downloads it made instead, or noise. Restoring the 140 MB archive costs about 1.2 s.
- **`npm ci --no-audit --no-fund`.** The audit is a network call and neither it nor the funding message is part of the definition of done, but the saving was too small to see.
- **Not taken: dropping `npm run typecheck` because `next build` also type-checks.** Next's `runTypeCheck.js` hides errors in `*.test.*`, `*.spec.*`, `__tests__/` and `__mocks__/` files, and stops at the first error, so the tests would no longer be type-checked.
- **Not taken: `typescript.ignoreBuildErrors`.** It saves 1.4 s of build, but a local `next build` would then succeed with type errors.
- **Not taken: a Chromium-only image** to shorten the image pull, the largest step. It would be a new dependency to maintain, for perhaps 8 s.

### Other speed decisions

- **Not taken: caching the browsers.** Playwright's [CI docs](https://playwright.dev/docs/ci) say "Caching browser binaries is not recommended, since the amount of time it takes to restore the cache is comparable" to downloading them, and that the Linux system dependencies "are not cacheable".
- **Not taken: parallel jobs.** Each job would pull the image and run `npm ci` again, about 30 s, to save at most the 15 s the checks took after setup on 2026-11-21. Running them in parallel inside the one job didn't pay either, as above. Reopen if a check grows slow enough to dominate. Reopened for the tooling's real tests in [#182](https://github.com/DetweilerRyan/split/issues/182), for reliability rather than speed, below.
- **Not taken: caching `.next/cache`.** On 2026-11-21, it saved about 2 s of build.
- **Not taken: `microsoft/playwright-github-action`.** Its README marks it deprecated, and the repository was archived on 2025-01-23.
- **`concurrency` with `cancel-in-progress`,** from 2026-11-21, stopped a run when a newer push to the same branch arrived, so nobody waits on an outdated run.
  - **Only on a pull request,** since [#329](https://github.com/DetweilerRyan/split/issues/329)'s review round on [#332](https://github.com/DetweilerRyan/split/pull/332), on 2026-12-10. With no required checks, a run on `main` is what finds a merge that broke it, so each push there keeps its run. A push queued behind one may still replace an older queued run, as GitHub's concurrency does.

## The tooling's real tests in their own job

- **The case.** [#182](https://github.com/DetweilerRyan/split/issues/182): on [run 46461527738](https://github.com/DetweilerRyan/split/actions/runs/46461527738), 2026-11-30, attempt 1, for #181, which didn't touch tooling, `stop-hook.real.test.ts`'s "says nothing when the checks pass" took 5954 ms against Vitest's default 5 s limit. The rerun passed in 639 ms, and four other green runs took 762 to 1013 ms. In the failed run, a test of the same file running the same three fake checks took 854 ms. So the test was stalled by load, not near the limit: `tooling-real` ran heavy files at once (`oxcrap/functions.real` 16 s, `property-soak.real` 12 s, `stop-hook.real` 20 s) on the 4-vCPU runner.
- **The owner's decisions, in the session on 2026-11-30:** keep the real tests in CI (removing them was raised and not taken), give `tooling-real` a timeout that fits, move them to their own job, and run that job only when tooling changes.
- **Then every tooling test moved to that job,** on [#203](https://github.com/DetweilerRyan/split/pull/203#issuecomment-7296467362), 2026-12-01: "all of toolings tests should run in this new ci job and none of them should be run by the definition of done job". So on 2026-12-01 the job became `Tooling tests` and ran `npm run test:tooling` whole: unit tests, real tests and oxCrap's features. oxCrap's score of itself, `npm run oxcrap:tooling`, moved with them, since it reads the coverage the tooling's unit tests write. `Definition of done` ran `npm run oxcrap:app`. With no CI step left needing them, the `test:tooling:unit`, `:real` and `:features` scripts the first version added were removed. Without a browser, all three kinds passed locally, and `oxcrap:tooling` found nothing.
- **A tooling test that needs the browser runs in `Definition of done`,** under `npm run test:e2e`. On #251 the session asked: "Should #251's offline spec be documented as a tooling test that runs in the Playwright end-to-end project (recommended), rather than as a new kind of end-to-end file?" The owner answered "yes, document it as a tooling test" ([question](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7506538852), [answer](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315)). On #251, merged 2026-12-08, the test was `e2e/offline.spec.ts`, which checks the end-to-end actors' network blocks.
  - **It's an exception to the owner's #203 rule** that no tooling test runs in `Definition of done` ([comment](https://github.com/DetweilerRyan/split/pull/203#issuecomment-7296467362)). The question didn't name that rule. The owner has been told, and can overrule it.
  - **Why:** it needs the real browser, the actors and the app, which the end-to-end run already starts. On 2026-12-08, that run happened whenever CI ran, while `Tooling tests` skipped when no tooling path changed.
- **Not taken: removing them from CI.** On 2026-11-30, they were the only tests that ran the real oxlint config, `.rev-dep.config.jsonc`, the stop hook and oxCrap on real files; unit tests stubbed the processes. The stop hook ran them only in Claude sessions and only for tooling changes, so a dependency bump would never run them.
- **Timeout of 15 s, on the project.** On 2026-11-30, the slowest real tests took about 3 s in CI. Every real test spawned programs and shared the load, so on 2026-12-01 the timeout went on the project rather than one test. `property-soak.real`'s own 60 s stayed. Trunk's write-up on timeouts ([death, taxes and timeouts](https://trunk.io/blog/death-taxes-and-timeouts-how-we-solved-one-of-them), read 2026-11-30) warns that raised timeouts become "a one-way ratchet" that hides hangs; an SAP HANA study ([arXiv 2402.05223](https://arxiv.org/pdf/2402.05223v3)) sets timeouts from passing runs' durations. 15 s is about five times the slowest pass.
- **Not taken: making the test run less.** Calling `node` instead of `npm run` saves about 100 ms a call (130 ms against 36 ms, measured in the sandbox), nothing against a 5 s stall.
- **Not taken: `retry`.** [VS Code's flakiness guide](https://www.github.com/microsoft/vscode/wiki/Dealing-with-Test-Flakiness) and [GitLab's](https://docs.gitlab.com/development/testing_guide/unhealthy_tests.html) say retries hide how often a test is unstable.
- **Not taken: limiting Vitest's workers** for `tooling-real`. It would slow every run for a rare stall; its own runner removes the contention with the other checks instead.
- **15 s is the project's limit, and a file whose tests start heavier programs sets its own.** `test-flaky.real.test.ts` does: a test of it outran 15 s on a busy runner ([#548](https://github.com/DetweilerRyan/split/issues/548)), and [its sidecar](../../scripts/test-flaky/test-flaky.real.test.meta.md) has what was measured.
- **No container.** The real tests need Node and git but no browser: all 468 passed locally on 2026-11-30 with `PLAYWRIGHT_BROWSERS_PATH` pointing nowhere. So from 2026-12-01, the job skipped the Playwright image pull, the largest setup step.
- **Filtered in a job step, not with `on.pull_request.paths`.** GitHub's [troubleshooting required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) says a workflow skipped by a path filter leaves its required check pending and blocks merging. A step that skips the rest of the job lets the job finish green. The [community request](https://github.com/orgs/community/discussions/44490) for path-filtered required checks to pass is open. Since [#329](https://github.com/DetweilerRyan/split/issues/329), no check is required, and on 2026-12-10 the step stayed so that requiring checks again needs no change to the workflow.
- **Not taken: a path-filter action** such as `dorny/paths-filter`. It would be a new dependency, and `tj-actions/changed-files`, the other common one, was compromised in March 2025 ([CVE-2025-30066](https://www.cisa.gov/news-events/alerts/2025/03/18/supply-chain-compromise-third-party-github-action-cve-2025-30066)). A pull request's checkout is its merge commit, whose first parent is the base branch, so `git diff HEAD^1 HEAD` with `fetch-depth: 2` gives the pull request's changes.
- **The filter's paths,** on 2026-12-11, were the stop hook's `TOOLING` list, plus files the job's tests read that the list doesn't name: `oxlintrc.real.test.ts`, `package-lock.json` (`prepare-sandbox.real`, and every tool's version), `vitest.config.ts` (`property-soak.real` loads it), `e2e/liveblocksDevServer.ts` (`e2e/thisMachine.ts` imports it) and `ci.yml` itself.
  - **The dev server module left the filter on [#431](https://github.com/DetweilerRyan/split/pull/431), on 2026-12-16.** It moved to `test-environment/`, and `e2e/thisMachine.ts` stopped importing it. `prepare-sandbox.real` writes a fake of its own, so no tooling test read it.
  - **`app/browser-tests.setup.ts`, `app/index.css`, `postcss.config.js`, `src/utils/scheduler.ts` and `tsconfig.json` joined on [#514](https://github.com/DetweilerRyan/split/issues/514), on 2026-12-22.** `motion-tests.real` checks that each shared file `motion-tests.ts` names exists.
  - **`.storybook`, `next.config.ts` and `src/domain/money/iso4217.json` are in the filter,** since `story-tests.real` checks that each path `story-tests.ts` names exists.
  - **`app/service-tests.global-setup.ts` is in the filter,** since `service-tests.real` checks that each file `service-tests.ts` names exists.
- **Always on `main`.** Path filters miss hidden dependencies ([Gleb Bahmutov on testing monorepo apps](https://glebbahmutov.com/blog/test-monorepo-apps), read 2026-11-30), and these tests had two the filter left out on purpose. Running on every push to `main` catches such a break after merge. Adding `src/` and `app/` to the filter would run the real tests on nearly every pull request, undoing it.
  - **`oxcrap/functions.real`** scored every file in `src/` and `app/`. [#205](https://github.com/DetweilerRyan/split/pull/205), merged 2026-12-01, moved it to fixtures of its own before this merged.
  - **`property-soak.real`'s "is loaded by" checks** ran `src/domain/money/currency.property.test.ts`, which the filter doesn't name. [#207](https://github.com/DetweilerRyan/split/issues/207) moved them to fixtures on 2026-12-01, after this merged. `vitest.config.ts` stayed in the filter, since the checks run it as their subject.
  - **Real tests may no longer read the repository's code as data,** under [real testing's test data rules](testing/real-testing.md#test-data) ([#208](https://github.com/DetweilerRyan/split/pull/208)). So the filter needs only the files real tests run as their subject.

## The motion tests and stories in a job of their own

- **From [#514](https://github.com/DetweilerRyan/split/issues/514), on 2026-12-22,** which took motion tests out of `npm test`, so the `Definition of done` job no longer ran them. [Motion testing's sidecar](testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them) has the owner's words.
- **All of them on `main`,** as the issue's plan says. Choosing by a branch's changes [can miss one](testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them).
- **A job of its own, though it installs again:** the motion tests time real animations, so they run apart from the other checks. A flake in one then leaves the other checks' results alone.
- **On a pull request with the `ci` label, only those its changes could affect.** The session's call. It checks what the author's own run did, on another machine.
  - **Option not taken: all of them,** which the owner's words rule out for a change that can't affect motion.
  - **Option not taken: none,** which would leave a change to motion unchecked by the CI run someone asked for.
- **It checks out all history,** since choosing needs the merge base with `origin/main`.
- **The stories run in the motion tests' job, as steps of their own.** Both play motion on real time in a browser, and need the same image, history and install.
  - **Option not taken: a job of their own.** It would pull the image and install everything again, 34 s, for 32 s of stories. On [run 51186105279](https://github.com/DetweilerRyan/split/actions/runs/51186105279), 2026-12-22, which ran every one of both kinds, the shared job took 242 s and `Definition of done` 353 s. So the stories don't lengthen a run. **(evidence)**
  - **Option not taken: a step in `Definition of done`.** That job is the longest. Beside its other browser tests, a story failed on [#517](https://github.com/DetweilerRyan/split/pull/517)'s run, on 2026-12-22. **(evidence)**
  - **A labelled pull request runs the changed ones, and `main` runs all,** for the motion tests' reasons above.
  - **Cost:** the two share one job result, so a reader opens it to see which failed.
  - **Reopen when:** this job becomes the longest.

## The entry imports check

- **Its own step after Production build,** since #297 moved it out of `npm run lint` for #287, on 2026-12-09. Why it runs there, and the local timings, are in [the check's sidecar](../../scripts/check-entry-imports/README.meta.md#the-module-graph-since-287).
- **Measured in CI on #297, on 2026-12-09** ([run 48350070743](https://github.com/DetweilerRyan/split/actions/runs/48350070743)), against `main`'s [run 48339418482](https://github.com/DetweilerRyan/split/actions/runs/48339418482):
  - **The step took 10 s,** and `Definition of done` 2 min 34 s, against 2 min 22 s.
  - **The real test made `Tooling tests`' step take 75 s,** against 50 s, since it analyzed 13 fixture apps on 2026-12-09.

## Container settings

- **`--user 1001`,** from 2026-11-21, followed the container example in Playwright's CI docs. It ran as the runner's own user, so files the job wrote in the workspace stayed writable by the runner's post steps.
- **Node 26 through `actions/setup-node`,** from 2026-11-21, not the image's own Node, so CI used the version the [sandbox kit](../../.sbx-kits/splitsmart/splitsmart.dockerfile) did.
- **`NEXT_TELEMETRY_DISABLED`,** set from 2026-11-21, stops `next build` from sending telemetry from CI.

## Pins

- **Versions chosen on 2026-11-21:** `actions/checkout` v7.0.1 (published 2026-07-20) and `actions/setup-node` v7.1.0 (published 2026-10-08), the newest releases at least two weeks old. The image was `v1.65.0-noble`, matching `playwright` 1.65.0.

## actionlint

Why actionlint was chosen, and how its image is pinned, are in [github-workflows.meta.md](github-workflows.meta.md#tools). These are the reasons for its place in CI.

- **Findings went to the job log from 2026-12-08.** Not taken: actionlint's [problem matcher](https://github.com/rhysd/actionlint/blob/main/docs/usage.md#problem-matchers), which #241 called optional. It would annotate the pull request's lines, for a matcher file and a step to load it.
- **Its first run, on 2026-12-08, found one finding,** as #241's trial on 2026-12-03 did: shellcheck's SC2086 on `git diff --quiet HEAD^1 HEAD -- $PATHS` in the `Tooling tests` job. It was fixed that day with an array rather than suppressed, for the reasons in [github-workflows.meta.md](github-workflows.meta.md#checking-a-workflow).
- **It cost about a second in CI on 2026-12-08.** The `Workflow security` job took 9 s before ([run 48084819776](https://github.com/DetweilerRyan/split/actions/runs/48084819776), `main`) and 9 s after ([run 48089272715](https://github.com/DetweilerRyan/split/actions/runs/48089272715), #255). Pulling and running actionlint took 1.3 s of the step's 4 s.

## The Firewall workflow

- **The firewall is configured from the repository,** through Vercel's REST API, as [#235](https://github.com/DetweilerRyan/split/issues/235) settled. It was a `PUT` alone until 2026-12-08, after Hobby's refusals on [#277](https://github.com/DetweilerRyan/split/issues/277), below. The owner preferred that to configuring it in the dashboard. On 2026-12-03, the workflow sent it with `curl` and checked the answer with `jq`, both already on GitHub's `ubuntu-latest` runner.
- **jq is approved** by the owner on 2026-12-03 ([recorded](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7383561635)). On 2026-12-08, `scripts/check-firewall-config.sh`, `scripts/firewall-patch.sh` and their tests ran it, and the dev container installed it from Debian's apt. Not taken: rewriting the check in TypeScript, which would need no jq.
- **A project-scoped token, with an expiry:** Vercel's [access tokens page](https://vercel.com/docs/accounts/access-tokens) offers tokens scoped to one project, with an expiry. Its [OIDC exchange](https://vercel.com/docs/oidc/policies) covers only Turborepo and the Container Registry, not the REST API, so on 2026-12-03 the workflow still needed a stored token.
- **From 2026-12-03, the check compared every setting in the file, not only rule names,** and required each rule to be valid and active. Vercel can store a rule it marks invalid, with `valid: false` and `validationErrors`, per the GET response schema in its [OpenAPI spec](https://openapi.vercel.sh/). An independent review of [#239](https://github.com/DetweilerRyan/split/pull/239) found that a names-only check passed such a rule.
- **[#277](https://github.com/DetweilerRyan/split/issues/277): Hobby refused two `PUT`s that replaced the live rate limit rule.** Both runs read the live configuration first: one rate limit rule, `rule_limit_mcp_requests_per_ip_MFVKA2`, with one condition group (`/api/mcp`, `POST`), applied on 2026-12-03 by the only successful run ([run 47181019172](https://github.com/DetweilerRyan/split/actions/runs/47181019172), at cf57799). That run's `PUT` went into a project whose live configuration was `null`, with no rule to replace. Both refusals were HTTP 402: "Hobby projects can have 1 active rate limit rule. Upgrade to Pro to add more." Each left the live configuration as it was.
  - **The first refusal** ([run 47958905538](https://github.com/DetweilerRyan/split/actions/runs/47958905538), 2026-12-08, after #243) sent one rule with two condition groups, one per route, and no `id`.
  - **[#278](https://github.com/DetweilerRyan/split/pull/278) removed both causes it could find,** on 2026-12-08. `vercel/firewall.json` matched both paths in one condition, `inc`: "An exact string match, matching any of the provided values", per Vercel's [rule configuration reference](https://vercel.com/docs/vercel-firewall/vercel-waf/rule-configuration#operators). The OpenAPI schema lets a condition's `value` be a list of up to 75 strings. `scripts/firewall-request.sh` carried the live rule's `id` into the `PUT`.
    - **Its sources:** the `PUT` schema in Vercel's [OpenAPI spec](https://vercel.com/openapi.json) accepts an optional `id` on each rule. The [rate limiting docs](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting#limits) give Hobby's "Number of rules" as "1 per project", and say nothing of condition groups.
    - **The id cause was called a long shot.** Vercel's Terraform provider says "PUT regenerates every custom-rule ID" ([`resource_firewall_config.go`](https://github.com/vercel/terraform-provider-vercel/blob/d880ffc559c301a7c329dea95dff40c022875260/vercel/resource_firewall_config.go)), and its [issue #623](https://github.com/vercel/terraform-provider-vercel/issues/623) found a `PUT`'s ids reissued. The owner kept the script as insurance on 2026-12-08 ([comment](https://github.com/DetweilerRyan/split/pull/278#issuecomment-7529196337)).
  - **The second refusal** ([run 48154780295](https://github.com/DetweilerRyan/split/actions/runs/48154780295), 2026-12-08, after #278 merged as 40a0cb4) sent one rule, one condition group, and the live `id`. So neither of #278's causes was it.
  - **What's left:** Vercel's `PUT` counts the live rate limit rule as well as the one replacing it, whatever the `id`. Only CI holds the token, so that's inferred from the three runs, not confirmed. No report of it was found: the provider's issues, GitHub's issue search and [Vercel's community forum](https://community.vercel.com/) were searched on 2026-12-08 for the error's text, "402" and "rate limit rule".
- **So from 2026-12-08, a run updated a live rate limit rule in place, with `PATCH /v1/security/firewall/config`, and a `PUT` followed only when the file still wasn't live.** `scripts/firewall-patch.sh` wrote the body.
  - **On 2026-12-08, the body was `{"action": "rules.update", "id": <live rule's id>, "value": <the rule>}`.** In the [OpenAPI spec](https://vercel.com/openapi.json) (`updateFirewallConfig`, read 2026-12-08), the "Update a custom rule" variant requires `action`, `id` and `value`. Its `value` requires `name`, `active`, `conditionGroup` and `action`, has no `id`, and sets `additionalProperties: false`. So, on 2026-12-08, the script dropped any `id` from the rule.
    - **The spec's `oneOf` pairs action names with the wrong schemas:** its `rules.update` enum sits on a variant described as "Remove a ruleset", whose `value` is a string. So the body came from the variant's description and from code that calls it.
    - **Vercel's Terraform provider** sends `Action: "rules.update"`, `ID` the current rule's id, and `Value` the desired rule with its `ID` cleared. It sends `rules.insert`, `rules.remove` and `rules.priority` alike ([`resource_firewall_config.go` at 2d06b69](https://github.com/vercel/terraform-provider-vercel/blob/2d06b6951e82eae4ec9edf71dfedb28fe3827e48/vercel/resource_firewall_config.go), `updateFirewallRules`). It uses `PATCH` whenever only rules changed, and `PUT` otherwise. It reads the result from `/v1/security/firewall/config/active`, matching rules by id.
    - **Vercel Labs' [`vercel-bulk-waf-rules`](https://github.com/vercel-labs/vercel-bulk-waf-rules/blob/4c29f89a0f818e9b5cf23ca7c8aab84a8c6cd007/scripts/vercel-bulk-waf-rules.sh)** sends `{action: "rules.update", id: $existing_rule_id, value: $rule_value}` the same way.
    - **The `PATCH` likely changes the active configuration, not a draft, but it's unconfirmed.** Vercel keeps drafts: the spec has `POST /v1/security/firewall/config/{configVersion}/activate`, "Promotes a draft WAF config to an active config", and the `GET` answer requires `active`, `draft` and `versions`.
      - **Vercel's CLI updates rules in a draft:** `patchFirewallDraft` sends its `PATCH` to `/config/draft`, not `/config` ([`patch-firewall-draft.ts` at c628be7](https://github.com/vercel/vercel/blob/c628be7835e03a965b93e9cf9e2bd5ac2acbf5eb/packages/cli/src/util/firewall/patch-firewall-draft.ts)), and `firewall rules update` then calls `offerAutoPublish`.
      - **A Hobby report on Vercel's forum** ([2026-10-10](https://community.vercel.com/t/vercel-waf-api-unexpectedly-promotes-configuration-on-patch-hobby-plan/50530)) says a `PATCH` to `/config` "returned HTTP 200 and unexpectedly created an active WAF configuration", logged as `firewall-config-promoted`. The same post says "Vercel Support previously advised that PATCH operations modify only the unpublished draft."
      - **The provider's read of `/active` matches rules by id,** and `rules.update` keeps the id. So it wouldn't notice an update that stayed in a draft.
      - **So, on 2026-12-08, the step logged the `draft` after reading the configuration back.** If the old rule is still active and the draft holds the file's, the update went to a draft. Publishing it is the owner's call, in the dashboard or by a step using the activate endpoint.
    - **The spec's other actions,** with schemas matched by their descriptions: `rules.insert` ("Add a custom rule": a rule as `value`), `rules.remove` (`id`), `rules.priority` ("Reorder a custom rule": `id`, and a number as `value`), `crs.update` and `crs.disable` (enable or disable a managed rule by id, such as `xss`), `ip.insert`, `ip.update` and `ip.remove` (IP blocking rules), `managedRules.update` (a managed ruleset, such as `bot_protection`), and `firewallEnabled`. Three more variants, for bot ID, log headers and managed rule groups, name no action. None was needed on 2026-12-08, while the file held one rule and the rest of it was live.
  - **The `PATCH` answer's schema is only `{"type": "object"}`,** so, on 2026-12-08, the step read the configuration back with a `GET` for the check.
  - **Pairing the first rate limit rule of each side,** as the step did on 2026-12-08, fits Hobby's one rate limit rule. A file with two would be refused on Hobby anyway.
  - **On 2026-12-08, the `PUT` still followed when the file wasn't live after the `PATCH`,** such as when another setting or rule changed, or there was no live rate limit rule to update. With no live rate limit rule, the `PUT` is the one Vercel has accepted. With one, it may be refused as #277's were; the `PATCH` has already updated the rule then.
  - **Whether the file is live is decided by the check the run ends with,** `scripts/check-firewall-config.sh` on 2026-12-08, so the two can't disagree.
  - **Never empty or worse:** `rules.update` replaces one rule's settings and removes nothing. On 2026-12-08, the `PUT` sent the whole file, as before. Both refusals seen, of a `PUT`, changed nothing; no `PATCH` had run by 2026-12-08. ci.md lists what each failed step can leave.
  - **From 2026-12-08, restoring worked through the same `PATCH`.** Restoring the last working file, cf57799's, would update the live rule back. A restore by `PUT` would likely have been refused while a rate limit rule was live.
  - **From 2026-12-08, the fallback `PUT` sent `vercel/firewall.json` as it is.** The owner chose on 2026-12-08 to delete `scripts/firewall-request.sh`, which carried the live ids into it ([comment](https://github.com/DetweilerRyan/split/pull/280#issuecomment-7532943499)). Run 48154780295 sent the live id and was refused anyway, and the provider says a `PUT` regenerates every custom-rule id.
  - **Not taken:**
    - **A fallback `PUT` with the rules as they are live, and the rest of the file.** Under the likeliest cause it would be refused too, since it still holds a live rate limit rule. And when accepted, it would leave the file's other rule changes out. The file makes everything the file's when Vercel accepts it.
    - **A `PATCH` per change for every rule and setting,** as the provider does. It needs a loop of calls in a step holding the token, for changes the file didn't make on 2026-12-08. Reopen when the file gains a setting or a rule that differs from what's live.
    - **[#278](https://github.com/DetweilerRyan/split/pull/278)'s reason for not taking `PATCH`,** that a failure partway could leave a mix of old and new rules. With one rule, the `PATCH` is all or nothing.
    - **Upgrading to Pro,** which allows 40 rate limit rules. [#237](https://github.com/DetweilerRyan/split/issues/237) settled one rule for both routes.
    - **A `re` condition on `^/api/(mcp|liveblocks-auth)$`.** `inc` says the same with exact matches, and needs no regular expression.
  - **`inc` and `ninc` lists match in any order** in `scripts/check-firewall-config.sh`, on 2026-12-08. They are sets, and nothing in Vercel's docs promises it answers them in the order sent. A reordered answer would otherwise fail a run whose rule is live. Every other array still matched in order.
  - **Proven only after the merge,** by the Firewall run on `main` that the change starts.
- **On 2026-12-03, the firewall's limit, 30 POSTs a minute per IP, was shared by every claude.ai user.** claude.ai calls MCP servers from Anthropic's published [outbound range](https://platform.claude.com/docs/en/api/ip-addresses), 160.79.104.0/21. So all its users together get about 7 room creations a minute in each Vercel region. Claude Code and other local clients use each user's own IP. The fifth independent review of #239 found this. The owner chose on 2026-12-03 to keep 30 while traffic is small ([comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7380678189)). Revisit it when real use nears the limit: raise `limit` in `vercel/firewall.json`, or exempt Anthropic's range.
