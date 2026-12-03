# CI

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs the [definition-of-done checks](../../AGENTS.md#definition-of-done) on every pull request and every push to `main`, in three GitHub Actions jobs. `Tooling tests` runs `npm run test:tooling`, then `npm run oxcrap:tooling`: on a pull request only when a path the tooling's tests depend on changed, and on `main` always. `Workflow security` runs `npm run lint:workflows`, [zizmor](https://docs.zizmor.sh/)'s audit of the workflows, in Docker. `Definition of done` runs every other check, with `npm run oxcrap:app` for the CRAP score. A failing run blocks merging: the `guard on main` ruleset requires the `Definition of done`, `Tooling tests` and `Workflow security` checks, a branch up to date with `main`, a pull request, and a rebase merge. When `main` moves, rebase as [Submitting work](workflow/submitting-work.md#when-main-moves) says, and CI runs again.

## The Firewall workflow

[`.github/workflows/firewall.yml`](../../.github/workflows/firewall.yml) applies [`vercel/firewall.json`](../../vercel/firewall.json) as the Vercel project's whole firewall configuration. It runs when either file changes on `main`, and can be run by hand on `main`.

- **Each run replaces every firewall setting,** so change the firewall in the file, never in the dashboard.
- **Its job can reach only Vercel's API and GitHub.** `step-security/harden-runner` blocks every other host. A step that needs another host fails until it's added to `allowed-endpoints`.
- **A run fails unless the live configuration matches the file,** with every rule valid and active. Its log shows the configuration it replaced, and Vercel's errors.
- **Its secrets live in the `vercel-firewall` environment,** which [Sandbox secrets](../sandbox/secrets.md#secrets-this-repository-uses) lists. Create the environment before the workflow first runs, with deployment branches limited to `main`. A run creates a missing environment itself, with no protection.

## When a run fails

1. **Find the failed step.** Each check is its own step, named as in the definition of done.

   ```bash
   gh pr checks <n>
   gh run view <run-id> --log-failed
   ```

2. **Reproduce it locally** with the same `npm run` command, fix it, and push. Don't re-run a failed job hoping it passes; if a check fails in CI and passes locally, find out why.
3. **Put a ready pull request back to draft** while CI fails, as [Submitting work](workflow/submitting-work.md#draft-until-done) says.

## Updating what CI runs

- **`playwright`, `@playwright/test` and the container image move together.** The image tag in `ci.yml` (`mcr.microsoft.com/playwright:v<version>-noble`) must equal the `playwright` and `@playwright/test` versions in `package.json`. Change all three in the same commit, after checking the tag exists:

  ```bash
  curl -s https://mcr.microsoft.com/v2/playwright/tags/list | grep -o '"v<version>-noble"'
  ```

- **The Liveblocks dev server's image moves as one.** The `liveblocks` service in `ci.yml` must name the image [`e2e/liveblocksDevServer.ts`](../../e2e/liveblocksDevServer.ts) names, by the same digest. Change both in the same commit.
- **zizmor's image is pinned by digest in `package.json`'s `lint:workflows` script.** Update it as an action: a release at least two weeks old.
- **Set `persist-credentials: false` on every checkout.** zizmor fails a checkout that leaves its Git credential on the runner.
- **Pin each action to a full commit SHA,** with its release tag in a comment: `uses: actions/checkout@<sha> # v7.0.1`. Choose a release published at least two weeks earlier, as [dependencies](dependencies.md#after-approval) says for packages. Resolve the SHA with `gh api repos/<owner>/<action>/commits/<tag> -q .sha`.
- **Use the standard `ubuntu-latest` runner,** never a larger runner. Larger runners are billed even on a public repository.
- **Run every tooling test, and oxCrap's score of itself, in the `Tooling tests` job only.** Keep the other checks in the `Definition of done` job.
- **Split another check into its own job only when a measured run shows it holding the others up, or slowed by them.** Say which in the pull request.
- **Keep `Tooling tests`' path filter whole.** When a tooling test starts reading a file outside the filter's `PATHS`, or the stop hook's `TOOLING` list gains a path, add it to `PATHS` in the same pull request. Filter with a job step, not with the workflow's `paths:`, which leaves a required check pending when it skips.
- **Report the run time** in the pull request that changes `ci.yml`: the total, and the steps that changed.
- **A new action or image is a new dependency.** It needs the owner's approval, as [dependencies](dependencies.md) says.

## Changing this document

The reasons for these rules, the measured run times, and the options not taken are in [ci.meta.md](ci.meta.md). Read it only when changing or questioning a rule here.
