# CI

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs the [definition-of-done checks](../../AGENTS.md#definition-of-done) in four GitHub Actions jobs. `Tooling tests` runs `npm run test:tooling`, then `npm run oxcrap:tooling`. On a pull request it runs `npm run test:tooling:changed`, which runs both only when the pull request changes a path they depend on. `Workflow security` runs `npm run lint:workflows` in Docker: [zizmor](https://docs.zizmor.sh/)'s security audit of the workflows, then [actionlint](https://github.com/rhysd/actionlint)'s check of their syntax, expressions and shell scripts. `Motion tests and stories` runs `npm run test:motion:changed` and `npm run test:stories:changed` on a pull request. Otherwise it runs every one, with `npm run test:motion` and `npm run test:stories`. `Definition of done` runs every other check, with `npm run oxcrap:app` for the CRAP score and `npm run test:service` for the service tests.

## When it runs

- **On every push to `main`.**
- **When run by hand,** from the Actions tab or with `gh workflow run ci.yml --ref <branch>`.
- **On a pull request only while it has the `ci` label,** "Run CI on this pull request". Adding the label starts a run, and each push while it's on starts another. Without it, the run skips every job.
- **A failing run doesn't block merging.** The `guard on main` ruleset requires no status checks. It requires a pull request, linear history and a rebase merge, and blocks force-pushes and deletion.
- **A pull request needs no CI run.** [Submitting work](../delivery/submitting-work.md#draft-until-done) says when to wait for one.

## The Audit workflow

[`.github/workflows/audit.yml`](../../.github/workflows/audit.yml) runs `npm run audit`, the check of known advisories that [Choosing and adding dependencies](dependencies.md#checking-for-known-advisories) describes. It isn't a definition-of-done check, so `ci.yml` doesn't run it.

- **It runs daily at 06:17 UTC, on every push to `main`, and when run by hand,** from the Actions tab or with `gh workflow run audit.yml --ref <branch>`. A schedule runs on `main` only.
- **It needs no secrets,** and reads only the repository.
- **A failed run is the owner's notice of a new advisory.** GitHub emails it to whoever last changed the workflow's `cron` line, and turns the schedule off after 60 days with no activity in the repository. Run it by hand to turn it back on.
- **A failed run's annotation says which kind of failure it was.** "No advisory was checked" means `npm audit` gave no report, twice; run the workflow again later. "Advisory or allow list" means the check found something.
- **When it found something,** reproduce it with `npm run audit`, then follow [Checking for known advisories](dependencies.md#checking-for-known-advisories) in a pull request. Don't re-run it hoping it passes.

## The Firewall workflow

[`.github/workflows/firewall.yml`](../../.github/workflows/firewall.yml) applies [`vercel/firewall.json`](../../vercel/firewall.json) as the Vercel project's whole firewall configuration. It runs when either file changes on `main`, and can be run by hand on `main`.

- **Change the firewall in the file, never in the dashboard.** Each run sets the live configuration from the file.
- **Each run updates a live rate limit rule in place,** with a `PATCH`, as [`scripts/firewall-patch.sh`](../../scripts/firewall-patch.sh)'s header comment says. Hobby has refused every `PUT` that replaced one.
- **Each run sends `vercel/firewall.json` in a `PUT` only when the file still isn't live after that.**
- **While a rate limit rule is live, change only that rule in the file.** Any other change goes by `PUT`, which Hobby has refused while a rate limit rule was live.
- **Keep the file to one rate limit rule, with one condition group.** The project is on Hobby, which allows one rate limit rule. Match several paths in one condition, such as `inc` with a list of paths.
- **When a run fails, find what it left from the failed step,** then check the live configuration in Vercel's dashboard:
  - **Building the `PATCH`:** the step changes nothing.
  - **The `PATCH`:** the live configuration is likely as it was. Vercel's 402 refusals of a `PUT` changed nothing.
  - **Reading the configuration after the `PATCH`:** the rate limit rule may be the file's. Run the workflow again by hand.
  - **The `PUT`:** the rate limit rule may be the file's, and the rest is likely as it was. The step before it logs what still differed from the file.
- **When the `PATCH` passed but the old rule is still active, read the `draft` it logged.** If the draft holds the file's rule, the update went to a draft. Ask the owner whether to publish the draft in the dashboard, or to add a step that activates it.
- **When Vercel accepts the file but the check fails,** the live rules may not be in force. Restore them from the last working file:

  1. **Find the commit of the last successful Firewall run:**

     ```bash
     gh run list --workflow firewall.yml --status success --limit 1 --json headSha
     ```

  2. **Restore `vercel/firewall.json` from that commit in a pull request:** `git checkout <headSha> -- vercel/firewall.json`.
  3. **Check the run its merge starts.** If no run starts, run the workflow by hand on `main`.

- **Its job can reach only Vercel's API and GitHub.** `step-security/harden-runner` blocks every other host. A step that needs another host fails until it's added to `allowed-endpoints`.
- **A run fails unless the live configuration matches the file,** with every rule valid and active. Its log shows the configuration it replaced, and Vercel's errors.
- **Its secrets live in the `vercel-firewall` environment,** which [Sandbox secrets](../sandbox/secrets.md#secrets-this-repository-uses) lists. Set the environment up as [GitHub workflows](github-workflows.md#security) says.

## When a run fails

1. **Find the failed step.** Each check is its own step, named as in the definition of done.

   ```bash
   gh pr checks <n>
   gh run view <run-id> --log-failed
   ```

2. **Reproduce it locally** with the same `npm run` command, fix it, and push. Don't re-run a failed job hoping it passes; if a check fails in CI and passes locally, find out why.
3. **Put a ready pull request back to draft** while CI fails, as [Submitting work](../delivery/submitting-work.md#draft-until-done) says.

## Updating what CI runs

Follow [GitHub workflows](github-workflows.md) for any workflow change. These rules are this repository's own:

- **`playwright`, `@playwright/test` and the container image move together.** The image tag in `ci.yml` (`mcr.microsoft.com/playwright:v<version>-noble`) must equal the `playwright` and `@playwright/test` versions in `package.json`. Change all three in the same commit, after checking the tag exists:

  ```bash
  curl -s https://mcr.microsoft.com/v2/playwright/tags/list | grep -o '"v<version>-noble"'
  ```

- **The Liveblocks dev server's image moves as one.** The `liveblocks` service in `ci.yml` and the `liveblocks` script in `package.json` must name the image [`test-environment/liveblocksDevServer.ts`](../../test-environment/liveblocksDevServer.ts) names, by the same reference: tag and digest. Change all three in the same commit.
- **Run the entry imports check after the production build,** in the `Definition of done` job.
- **Run the Storybook build after the entry imports check,** in the `Definition of done` job.
- **Run every tooling test, and oxCrap's score of itself, in the `Tooling tests` job only.** Keep the other checks in the `Definition of done` job.
  - **The exception is a tooling test that needs the browser.** It runs under `npm run test:e2e`, in the `Definition of done` job.
- **Run every tooling test and that score on each push to `main`,** with `npm run test:tooling`, then `npm run oxcrap:tooling`. That run catches what [choosing by a branch's changes](testing/tooling-testing.md#running-them) misses.
  - **On a pull request, run `npm run test:tooling:changed`.**
  - Wrong: `npm run test:tooling:changed` on `main`.
- **Keep no list of the tooling tests' paths in the workflow.** [Tooling testing](testing/tooling-testing.md#running-them) says where the list is, and when to add a path.
  - **Filter with a job step, not with the workflow's `paths:`.**
- **Run every motion test and every story on each push to `main`,** in the `Motion tests and stories` job, never in `Definition of done`. That run catches what choosing by a branch's changes misses.
  - **Run the stories even when a motion test fails,** so one failure doesn't hide the other.
  - Wrong: running only the changed ones on `main`.
- **Run every service test in the `Definition of done` job, for a pull request too,** with `npm run test:service`. The job already runs their service, and the run catches what [choosing by a branch's changes](testing/service-testing.md#running-them) misses. [Service testing's sidecar](testing/service-testing.meta.md#run-only-for-a-change-that-could-affect-them) has the reasons.
  - Wrong: `npm run test:service:changed` in the job.
- **Never run in CI what [Testing conventions](testing/testing-conventions.md#runs-to-make-only-by-hand) says to run only by hand,** such as `npm run test:flaky`.
- **Split another check into its own job only when a measured run shows it holding the others up, or slowed by them.** Say which in the pull request.
- **Give each job the `ci` label's `if`.** A job without it runs on every pull request.
- **Report the run time** in the pull request that changes `ci.yml`: the total, and the steps that changed.

## Changing this document

The reasons for these rules, the measured run times, and the options not taken are in [ci.meta.md](ci.meta.md). Read it only when changing or questioning a rule here.
