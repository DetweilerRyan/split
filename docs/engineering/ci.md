# CI

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs the [definition-of-done checks](../../AGENTS.md#definition-of-done) on every pull request and every push to `main`, in three GitHub Actions jobs. `Tooling tests` runs `npm run test:tooling`, then `npm run oxcrap:tooling`: on a pull request only when a path the tests it runs depend on changed, and on `main` always. `Workflow security` runs `npm run lint:workflows` in Docker: [zizmor](https://docs.zizmor.sh/)'s security audit of the workflows, then [actionlint](https://github.com/rhysd/actionlint)'s check of their syntax, expressions and shell scripts. `Definition of done` runs every other check, with `npm run oxcrap:app` for the CRAP score. A failing run blocks merging. The `guard on main` ruleset requires the `Definition of done`, `Tooling tests` and `Workflow security` checks, a branch up to date with `main`, a pull request, and a rebase merge. When `main` moves, rebase as [Submitting work](workflow/submitting-work.md#when-main-moves) says, and CI runs again.

## The Firewall workflow

[`.github/workflows/firewall.yml`](../../.github/workflows/firewall.yml) applies [`vercel/firewall.json`](../../vercel/firewall.json) as the Vercel project's whole firewall configuration. It runs when either file changes on `main`, and can be run by hand on `main`.

- **Each run replaces every firewall setting,** so change the firewall in the file, never in the dashboard.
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
3. **Put a ready pull request back to draft** while CI fails, as [Submitting work](workflow/submitting-work.md#draft-until-done) says.

## Updating what CI runs

Follow [GitHub workflows](github-workflows.md) for any workflow change. These rules are this repository's own:

- **`playwright`, `@playwright/test` and the container image move together.** The image tag in `ci.yml` (`mcr.microsoft.com/playwright:v<version>-noble`) must equal the `playwright` and `@playwright/test` versions in `package.json`. Change all three in the same commit, after checking the tag exists:

  ```bash
  curl -s https://mcr.microsoft.com/v2/playwright/tags/list | grep -o '"v<version>-noble"'
  ```

- **The Liveblocks dev server's image moves as one.** The `liveblocks` service in `ci.yml` and the `liveblocks` script in `package.json` must name the image [`e2e/liveblocksDevServer.ts`](../../e2e/liveblocksDevServer.ts) names, by the same digest. Change all three in the same commit.
- **actionlint's image moves by version and digest together.** `package.json`'s `lint:workflows:actionlint` script pins `docker.io/rhysd/actionlint` 1.7.12 by digest `sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667`. To update it:
  1. Choose a [release](https://github.com/rhysd/actionlint/releases) published at least two weeks earlier, as [GitHub workflows](github-workflows.md#security) says.
  2. Pull its tag, which prints the digest to pin:

     ```bash
     docker pull docker.io/rhysd/actionlint:<version>
     ```

  3. Put the digest in the script and the version and digest here, in the same commit, then run `npm run lint:workflows`.
- **Run every tooling test, and oxCrap's score of itself, in the `Tooling tests` job only.** Keep the other checks in the `Definition of done` job.
  - **The exception is a tooling test that needs the browser.** It runs under `npm run test:e2e`, in the `Definition of done` job.
- **Split another check into its own job only when a measured run shows it holding the others up, or slowed by them.** Say which in the pull request.
- **Keep `Tooling tests`' path filter whole.** When a tooling test the job runs starts reading a file outside `PATHS`, add the file to `PATHS`. Add each path the stop hook's `TOOLING` list gains, too. Do both in the same pull request. Filter with a job step, not with the workflow's `paths:`, which leaves a required check pending when it skips.
- **Report the run time** in the pull request that changes `ci.yml`: the total, and the steps that changed.

## Changing this document

The reasons for these rules, the measured run times, and the options not taken are in [ci.meta.md](ci.meta.md). Read it only when changing or questioning a rule here.
