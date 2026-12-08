# CI: reasons and sources

Why the rules in [CI](ci.md) are as they are, what was measured, and what was rejected. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

## Decisions

- **CI exists, and a failing run blocks merging.** Proposed in [#45](https://github.com/DetweilerRyan/split/issues/45). The owner approved the three dependencies and chose to block merging in the session on 2026-11-21, [recorded on #45](https://github.com/DetweilerRyan/split/issues/45#issuecomment-7056855615). Before this, `AGENTS.md` said "The repository has no CI, so nothing runs them for you".
- **The ruleset targets only `main`** (the default branch). The owner asked whether to target all branches; the check gates merges into `main`, where all work lands, and a ruleset on feature branches could get in the way of pushing and rebasing them. Set up by the owner on 2026-11-21 as `guard on main branch`, which also requires a pull request, linear history and rebase merges, and blocks force-pushes and deletion.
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

- **The second run** ([run 44863276153](https://github.com/DetweilerRyan/split/actions/runs/44863276153)), with the npm cache restored, also took 62 s: the cache made Node setup slower (6 s) and didn't shorten `npm ci` (9 s), and the container still took 23 s. Run-to-run variation of a few seconds is normal.
- **The third run** ([run 44948887831](https://github.com/DetweilerRyan/split/actions/runs/44948887831), PR #51, npm cache restored) took 58 s. The checks ran one after another for about 20 s: lint, formatting and types 1.4 s, tests 7.9 s, build 9.9 s. `oxlint` reported 4 threads on the runner. The step-by-step table is in [#52](https://github.com/DetweilerRyan/split/issues/52).
- **The container image** saves downloading Chromium on each run, and its system libraries. Pulling it is now the largest step.

### Tried in [#52](https://github.com/DetweilerRyan/split/issues/52), not taken

#52 proposed three changes to cut 10 to 13 s: run the five checks at the same time in one step, drop `cache: npm`, and run `npm ci --no-audit --no-fund`. All three were tried in [PR #53](https://github.com/DetweilerRyan/split/pull/53) and none saved measurable time, so the owner chose on 2026-11-21 to keep `ci.yml` as it was and record the results here, since the app may be too small to gain much from tuning CI yet.

- **Measured in CI.** Commit 7f9f40e made all three changes; on #53's branch, before the rebase merge, it was 200c39c, the commit the runs below tested. Three attempts of [run 44955290713](https://github.com/DetweilerRyan/split/actions/runs/44955290713), against the three runs above:

  | Step                  | Before (3 runs) | All three changes (3 attempts) |
  | :-------------------- | --------------: | -----------------------------: |
  | Total                 |    62, 62, 58 s |                   64, 58, 60 s |
  | Initialize containers |    21, 23, 20 s |                   24, 27, 22 s |
  | Set up Node 26        |       4, 6, 6 s |                      5, 4, 5 s |
  | `npm ci`              |     6, 9, 9.3 s |                    11, 7, 11 s |
  | The checks            |     15, –, 19 s |                   19, 13, 17 s |

  The second run's log has no per-check times, so it has no figure for the checks. Run-to-run variation in the container step (7 s) and `npm ci` (5 s) is larger than any of the three changes could save.

- **Running the checks together.** Each check's output went to its own log, printed afterwards in a `::group::` named for the check, with an `::error::` annotation for each failure. Run together in CI, tests took 9.3 to 14.0 s (7.9 s alone) and the build 11.8 to 17.3 s (9.9 s alone). The 4 threads `oxlint` reports behave like about 2 cores, so the checks mostly took turns. Locally, limited to 4 cores (`taskset -c 0-3`), they went from 11.8–12.4 s to 10.2–10.5 s. Reopen if the checks grow long enough that the runner's cores sit idle while one of them runs.
- **Types beside Production build would almost always work, if it is tried again.** `tsconfig.json` includes `next-env.d.ts` and `.next/types/**/*.ts`, which `next build` writes. Measured locally on 4 cores from a clean state on 2026-11-21: `next build` writes the four `.next/types/` files within about 10 ms, 2.5 s into a 7 s build, and `next-env.d.ts` about 5 s in. It doesn't write `tsconfig.tsbuildinfo`. From a clean state `tsc` checks none of these files, so CI doesn't type-check them; after a build it checks all five, and they pass. With `tsc` started at 13 offsets from 0 to 6 s into the build, three times each, all 39 trials passed. The only failure would be `tsc` reading a file in the 10 ms it is half-written. #53 ran Types before Production build, for a result that doesn't depend on timing, at a cost of at most 0.7 s.
- **Limiting Vitest's workers did nothing.** Locally on 4 cores, running all checks together, three runs each: `--maxWorkers=2` left the total at 10.2–10.3 s. `--maxWorkers=1` sped the build to 8.7–8.9 s but slowed tests to 9.9–10.5 s, for 9.9–10.5 s in total. No test took 1 s in any run, against Vitest's default limit of 5 s.
- **Dropping the npm cache.** `npm ci` deletes `node_modules` and unpacks every package again, so a restored cache never made it faster: 6 s with the cache empty, 9 s and 9.3 s restored. Without the cache it took 7 to 11 s, which may be the registry downloads it now makes, or noise. Restoring the 140 MB archive costs about 1.2 s.
- **`npm ci --no-audit --no-fund`.** The audit is a network call and neither it nor the funding message is part of the definition of done, but the saving was too small to see.
- **Not taken: dropping `npm run typecheck` because `next build` also type-checks.** Next's `runTypeCheck.js` hides errors in `*.test.*`, `*.spec.*`, `__tests__/` and `__mocks__/` files, and stops at the first error, so the tests would no longer be type-checked.
- **Not taken: `typescript.ignoreBuildErrors`.** It saves 1.4 s of build, but a local `next build` would then succeed with type errors.
- **Not taken: a Chromium-only image** to shorten the image pull, the largest step. It would be a new dependency to maintain, for perhaps 8 s.

### Other speed decisions

- **Not taken: caching the browsers.** Playwright's [CI docs](https://playwright.dev/docs/ci) say "Caching browser binaries is not recommended, since the amount of time it takes to restore the cache is comparable" to downloading them, and that the Linux system dependencies "are not cacheable".
- **Not taken: parallel jobs.** Each job would pull the image and run `npm ci` again, about 30 s, to save at most the 15 s the checks take after setup. Running them in parallel inside the one job didn't pay either, as above. Reopen if a check grows slow enough to dominate. Reopened for the tooling's real tests in [#182](https://github.com/DetweilerRyan/split/issues/182), for reliability rather than speed, below.
- **Not taken: caching `.next/cache`.** It saves about 2 s of build.
- **Not taken: `microsoft/playwright-github-action`.** Its README marks it deprecated, and the repository was archived on 2025-01-23.
- **`concurrency` with `cancel-in-progress`** stops a run when a newer push to the same branch arrives, so nobody waits on an outdated run.

## The tooling's real tests in their own job

- **The case.** [#182](https://github.com/DetweilerRyan/split/issues/182): on [run 46461527738](https://github.com/DetweilerRyan/split/actions/runs/46461527738), attempt 1, for #181, which didn't touch tooling, `stop-hook.real.test.ts`'s "says nothing when the checks pass" took 5954 ms against Vitest's default 5 s limit. The rerun passed in 639 ms, and four other green runs took 762 to 1013 ms. In the failed run, a test of the same file running the same three fake checks took 854 ms. So the test was stalled by load, not near the limit: `tooling-real` ran heavy files at once (`oxcrap/functions.real` 16 s, `property-soak.real` 12 s, `stop-hook.real` 20 s) on the 4-vCPU runner.
- **The owner's decisions, in the session on 2026-11-30:** keep the real tests in CI (removing them was raised and not taken), give `tooling-real` a timeout that fits, move them to their own job, and run that job only when tooling changes.
- **Then every tooling test moved to that job,** on [#203](https://github.com/DetweilerRyan/split/pull/203#issuecomment-7296467362), 2026-12-01: "all of toolings tests should run in this new ci job and none of them should be run by the definition of done job". So the job became `Tooling tests` and runs `npm run test:tooling` whole: unit tests, real tests and oxCrap's features. oxCrap's score of itself, `npm run oxcrap:tooling`, moved with them, since it reads the coverage the tooling's unit tests write. `Definition of done` runs `npm run oxcrap:app`. With no CI step left needing them, the `test:tooling:unit`, `:real` and `:features` scripts the first version added were removed. Without a browser, all three kinds passed locally, and `oxcrap:tooling` found nothing.
- **A tooling test that needs the browser runs in `Definition of done`,** under `npm run test:e2e`. On #251 the session asked: "Should #251's offline spec be documented as a tooling test that runs in the Playwright end-to-end project (recommended), rather than as a new kind of end-to-end file?" The owner answered "yes, document it as a tooling test" ([question](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7506538852), [answer](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315)). The test is `e2e/offline.spec.ts`, which checks the end-to-end actors' network blocks.
  - **It's an exception to the owner's #203 rule** that no tooling test runs in `Definition of done` ([comment](https://github.com/DetweilerRyan/split/pull/203#issuecomment-7296467362)). The question didn't name that rule. The owner has been told, and can overrule it.
  - **Why:** it needs the real browser, the actors and the app, which the end-to-end run already starts. That run happens on every pull request, while `Tooling tests` skips when no tooling path changed.
- **Not taken: removing them from CI.** They're the only tests that run the real oxlint config, `.rev-dep.config.jsonc`, the stop hook and oxCrap on real files; unit tests stub the processes. The stop hook runs them only in Claude sessions and only for tooling changes, so a dependency bump would never run them.
- **Timeout of 15 s, on the project.** The slowest real tests take about 3 s in CI. Every real test spawns programs and shares the load, so the timeout is on the project rather than one test. `property-soak.real`'s own 60 s stays. Trunk's write-up on timeouts ([death, taxes and timeouts](https://trunk.io/blog/death-taxes-and-timeouts-how-we-solved-one-of-them), read 2026-11-30) warns that raised timeouts become "a one-way ratchet" that hides hangs; an SAP HANA study ([arXiv 2402.05223](https://arxiv.org/pdf/2402.05223v3)) sets timeouts from passing runs' durations. 15 s is about five times the slowest pass.
- **Not taken: making the test run less.** Calling `node` instead of `npm run` saves about 100 ms a call (130 ms against 36 ms, measured in the sandbox), nothing against a 5 s stall.
- **Not taken: `retry`.** [VS Code's flakiness guide](https://www.github.com/microsoft/vscode/wiki/Dealing-with-Test-Flakiness) and [GitLab's](https://docs.gitlab.com/development/testing_guide/unhealthy_tests.html) say retries hide how often a test is unstable.
- **Not taken: limiting Vitest's workers** for `tooling-real`. It would slow every run for a rare stall; its own runner removes the contention with the other checks instead.
- **No container.** The real tests need Node and git but no browser: all 468 passed locally with `PLAYWRIGHT_BROWSERS_PATH` pointing nowhere. So the job skips the Playwright image pull, the largest setup step.
- **Filtered in a job step, not with `on.pull_request.paths`.** GitHub's [troubleshooting required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) says a workflow skipped by a path filter leaves its required check pending and blocks merging. A step that skips the rest of the job lets the job finish green. The [community request](https://github.com/orgs/community/discussions/44490) for path-filtered required checks to pass is open.
- **Not taken: a path-filter action** such as `dorny/paths-filter`. It would be a new dependency, and `tj-actions/changed-files`, the other common one, was compromised in March 2025 ([CVE-2025-30066](https://www.cisa.gov/news-events/alerts/2025/03/18/supply-chain-compromise-third-party-github-action-cve-2025-30066)). A pull request's checkout is its merge commit, whose first parent is the base branch, so `git diff HEAD^1 HEAD` with `fetch-depth: 2` gives the pull request's changes.
- **The filter's paths** are the stop hook's `TOOLING` list, plus files the job's tests read that it doesn't name: `oxlintrc.real.test.ts`, `package-lock.json` (`prepare-sandbox.real`, and every tool's version), `vitest.config.ts` (`property-soak.real` loads it), `e2e/liveblocksDevServer.ts` (`e2e/thisMachine.ts` imports it) and `ci.yml` itself.
- **Always on `main`.** Path filters miss hidden dependencies ([Gleb Bahmutov on testing monorepo apps](https://glebbahmutov.com/blog/test-monorepo-apps), read 2026-11-30), and these tests had two the filter left out on purpose. Running on every push to `main` catches such a break after merge. Adding `src/` and `app/` to the filter would run the real tests on nearly every pull request, undoing it.
  - **`oxcrap/functions.real`** scored every file in `src/` and `app/`. [#205](https://github.com/DetweilerRyan/split/pull/205) moved it to fixtures of its own, before this merged.
  - **`property-soak.real`'s "is loaded by" checks** ran `src/domain/money/currency.property.test.ts`, which the filter doesn't name. [#207](https://github.com/DetweilerRyan/split/issues/207) moved them to fixtures, after this merged. `vitest.config.ts` stays in the filter, since the checks run it as their subject.
  - **Real tests may no longer read the repository's code as data,** under [real testing's test data rules](testing/real-testing.md#test-data) ([#208](https://github.com/DetweilerRyan/split/pull/208)). So the filter needs only the files real tests run as their subject.

## Container settings

- **`--user 1001`** follows the container example in Playwright's CI docs. It runs as the runner's own user, so files the job writes in the workspace stay writable by the runner's post steps.
- **Node 26 through `actions/setup-node`,** not the image's own Node, so CI uses the version the [sandbox kit](../../.sbx-kits/splitsmart/splitsmart.dockerfile) uses.
- **`NEXT_TELEMETRY_DISABLED`** stops `next build` from sending telemetry from CI.

## Pins

- **Versions chosen on 2026-11-21:** `actions/checkout` v7.0.1 (published 2026-07-20) and `actions/setup-node` v7.1.0 (published 2026-10-08), the newest releases at least two weeks old. The image is `v1.65.0-noble`, matching `playwright` 1.65.0.

## actionlint

Why actionlint was chosen, and how its image is pinned, are in [github-workflows.meta.md](github-workflows.meta.md#tools). These are the reasons for its place in CI.

- **Findings go to the job log.** Not taken: actionlint's [problem matcher](https://github.com/rhysd/actionlint/blob/main/docs/usage.md#problem-matchers), which #241 called optional. It would annotate the pull request's lines, for a matcher file and a step to load it.
- **Its first run found one finding,** as #241's trial on 2026-12-03 did: shellcheck's SC2086 on `git diff --quiet HEAD^1 HEAD -- $PATHS` in the `Tooling tests` job. It's fixed with an array rather than suppressed, for the reasons in [github-workflows.meta.md](github-workflows.meta.md#checking-a-workflow).
- **It costs about a second in CI.** The `Workflow security` job took 9 s before ([run 48084819776](https://github.com/DetweilerRyan/split/actions/runs/48084819776), `main`) and 9 s after ([run 48089272715](https://github.com/DetweilerRyan/split/actions/runs/48089272715), #255). Pulling and running actionlint took 1.3 s of the step's 4 s.

## The Firewall workflow

- **The firewall is configured from the repository,** through a `PUT` to Vercel's REST API, as [#235](https://github.com/DetweilerRyan/split/issues/235) settled. The owner preferred that to configuring it in the dashboard. The workflow sends it with `curl` and checks the answer with `jq`, both already on GitHub's `ubuntu-latest` runner.
- **jq is approved** by the owner on 2026-12-03 ([recorded](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7383561635)). `scripts/check-firewall-config.sh`, `scripts/firewall-request.sh` and their tests run it, and the dev container installs it from Debian's apt. Not taken: rewriting the check in TypeScript, which would need no jq.
- **A project-scoped token, with an expiry:** Vercel's [access tokens page](https://vercel.com/docs/accounts/access-tokens) offers tokens scoped to one project, with an expiry. Its [OIDC exchange](https://vercel.com/docs/oidc/policies) covers only Turborepo and the Container Registry, not the REST API, so the workflow still needs a stored token.
- **The check compares every setting in the file, not only rule names,** and requires each rule to be valid and active. Vercel can store a rule it marks invalid, with `valid: false` and `validationErrors`, per the GET response schema in its [OpenAPI spec](https://openapi.vercel.sh/). An independent review of [#239](https://github.com/DetweilerRyan/split/pull/239) found that a names-only check passed such a rule.
- **One rule, with one condition group, carrying the live rule's id,** fixes [#277](https://github.com/DetweilerRyan/split/issues/277). The first run after #243 ([run 47958905538](https://github.com/DetweilerRyan/split/actions/runs/47958905538), 2026-12-08) was refused with HTTP 402: "Hobby projects can have 1 active rate limit rule. Upgrade to Pro to add more." The live configuration it would have replaced held one rate limit rule, `rule_limit_mcp_requests_per_ip_MFVKA2`, with one condition group. The file held one rule with two condition groups, one per route, and no `id`. The refusal left the live configuration as it was: #277 found the 2026-12-03 rule still live.
  - **Why ci.md promises no more than that:** it's the one refusal seen. Vercel's OpenAPI spec says only that the `PUT` "Creates or overwrite[s] the existing firewall configuration", not that a refused one changes nothing.
  - **The cause isn't pinned down,** since only CI holds the token. Two causes fit:
    - **Vercel counts a rule with no `id` as new, beside the live one.** The `PUT` schema in Vercel's [OpenAPI spec](https://vercel.com/openapi.json) accepts an optional `id` on each rule; only `name`, `active`, `conditionGroup` and `action` are required.
    - **Vercel counts each condition group of a rate limit rule as a rule.** Its [rate limiting docs](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting#limits) give Hobby's "Number of rules" as "1 per project", and say nothing of condition groups. Their only mention is for Pro response conditions: "If the rule has more than one condition group joined by **OR**, the response conditions apply no matter which group the request matched."
  - **The fix answers both.** `vercel/firewall.json` matches both paths in one condition, `inc`: "An exact string match, matching any of the provided values", per Vercel's [rule configuration reference](https://vercel.com/docs/vercel-firewall/vercel-waf/rule-configuration#operators). The OpenAPI schema lets a condition's `value` be a list of up to 75 strings. `scripts/firewall-request.sh` carries the live rule's `id` into the `PUT`.
  - **The id cause is a long shot.** Vercel's Terraform provider says "PUT regenerates every custom-rule ID" ([`resource_firewall_config.go`](https://github.com/vercel/terraform-provider-vercel/blob/d880ffc559c301a7c329dea95dff40c022875260/vercel/resource_firewall_config.go)). Its [issue #623](https://github.com/vercel/terraform-provider-vercel/issues/623) found a `PUT` carrying existing ids accepted, with new ids in the answer. So Vercel likely doesn't match rules by id on a `PUT`, and the condition groups are the likelier cause. The check ignores the answer's ids, as it already did.
  - **`scripts/firewall-request.sh` is kept as insurance,** as the owner chose on 2026-12-08 ([comment](https://github.com/DetweilerRyan/split/pull/278#issuecomment-7529196337)). Vercel doesn't document how Hobby counts rules, and each failed attempt costs a merge and a run on `main`.
  - **Matching by action, not only by place,** keeps the rate limit rule's id on the rate limit rule if a later file adds a deny rule before it.
  - **Not taken:**
    - **`PATCH` with `rules.update` and the live id,** which the provider uses for rules-only changes and the OpenAPI spec offers. It would split the apply into a call per change, so a failure partway could leave a mix of old and new rules.
    - **A `re` condition on `^/api/(mcp|liveblocks-auth)$`.** `inc` says the same with exact matches, and needs no regular expression.
    - **Upgrading to Pro,** which allows 40 rate limit rules. #237 settled one rule for both routes.
  - **`inc` and `ninc` lists match in any order** in `scripts/check-firewall-config.sh`. They are sets, and nothing in Vercel's docs promises it answers them in the order sent. A reordered answer would otherwise fail a run whose rule is live. Every other array still matches in order.
  - **Proven only after the merge,** by the Firewall run on `main` that the change to `vercel/firewall.json` starts.
- **The firewall's limit, 30 POSTs a minute per IP, is shared by every claude.ai user.** claude.ai calls MCP servers from Anthropic's published [outbound range](https://platform.claude.com/docs/en/api/ip-addresses), 160.79.104.0/21. So all its users together get about 7 room creations a minute in each Vercel region. Claude Code and other local clients use each user's own IP. The fifth independent review of #239 found this. The owner chose on 2026-12-03 to keep 30 while traffic is small ([comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7380678189)). Revisit it when real use nears the limit: raise `limit` in `vercel/firewall.json`, or exempt Anthropic's range.
