# GitHub workflows

How to write and change a workflow in `.github/workflows/`. [CI](ci.md) says what each of this repository's workflows does.

## What goes in the YAML

Keep the YAML to orchestration, and put logic in scripts.

- **Keep in the YAML:**
  - triggers, permissions, environments, jobs and actions;
  - anything tied to GitHub, such as `${{ }}` expressions, or writing `$GITHUB_ENV` or `$GITHUB_OUTPUT`;
  - a short step: one command, or one command and a check of its status.
- **Move a step with real logic into a script** in [`scripts/`](../../scripts/README.md), with its tests beside it. Real logic means branches beyond a status check, loops, or comparing data. Call the script from the step:

  ```yaml
  - name: Check the live configuration matches the file
    run: sh scripts/check-firewall-config.sh vercel/firewall.json applied.json
  ```

- **Keep a step that uses a production secret in the YAML.** The workflow's protections then guard it, and nobody can run it from their own machine.
- **Give a script's tests every program the script runs,** wherever `npm run test:tooling` runs: the sandbox, the dev container and CI.
- **Pass a `${{ }}` value to a script through `env:`,** never written into `run:` itself. A value written into `run:` becomes shell code.

## Security

- **Set `permissions: contents: read` at the top of every workflow.** Grant a job more only when it needs it, in that job.
- **Pin each action to a full commit SHA,** with its release tag in a comment: `uses: actions/checkout@<sha> # v7.0.1`.
  - Choose a release published at least two weeks earlier, as [dependencies](dependencies.md#after-approval) says for packages.
  - Resolve the SHA with `gh api repos/<owner>/<action>/commits/<tag> -q .sha`.
- **Pin each image by digest:** `<registry>/<owner>/<image>:<version>@sha256:<digest>`. Docker pulls by the digest; the version tag only labels it. The same two-week rule applies.
  - Get a release's digest by pulling its tag, which prints it: `docker pull <registry>/<owner>/<image>:<version>`.
  - The exception is CI's Playwright image, pinned by a tag that equals the npm version, as [CI](ci.md#updating-what-ci-runs) says.
- **Set `persist-credentials: false` on every checkout.** zizmor fails a checkout that leaves its Git credential on the runner.
- **Keep a secret in an environment that only `main` may deploy to,** never as a repository secret.
  - Create the environment before the workflow first runs. A run creates a missing environment itself, with no protection.
  - Give the job `if: github.ref == 'refs/heads/main'` too, so a run started by hand on another branch skips it.
- **Give each secret only to the steps that use it,** in their own `env:`. Never set a secret in a job's or a workflow's `env:`.
- **Block a job's network when it holds a production secret.** Make `step-security/harden-runner` its first step, with `egress-policy: block`, `disable-telemetry: true`, and only the hosts it needs in `allowed-endpoints`.
- **Never use `pull_request_target` or `workflow_run`.** They run with the repository's secrets on code a pull request controls.

## Runners and dependencies

- **Use the standard `ubuntu-latest` runner,** never a larger runner. Larger runners are billed even on a public repository.
- **A new action or image is a new dependency.** It needs the owner's approval, as [dependencies](dependencies.md) says.
- **zizmor's and actionlint's images are pinned in `package.json`'s `lint:workflows:zizmor` and `lint:workflows:actionlint` scripts.** Update each as [Security](#security) says for an image, then run `npm run lint:workflows`.

## Checking a workflow

- **Run `npm run lint:workflows` before pushing.** It's in the [definition of done](../../AGENTS.md#definition-of-done), and the `Workflow security` check runs it in CI.
- **Suppress a shellcheck finding in a `run:` script only on a simple command.** Put `# shellcheck disable=SC<code>` on the line before it, with the reason after it.
  - A directive before a compound command, such as `if`, `for`, `while`, `case`, `{ … }` or a function, covers the whole block. Move the command out of the block, or fix the finding.
- **Fix SC2086 on a list of words with an array,** not a suppression. Read the whole value, since `read` without `-d ''` stops at the first line:

  ```yaml
  run: |
    read -r -d '' -a files <<< "$FILES" || true
    cat "${files[@]}"
  ```

  - When each line holds one item, which may contain spaces, use `mapfile -t files < <(printf '%s' "$FILES")` instead. A here-string would add an empty last item.

- **Trial a workflow a pull request can't run** on a throwaway branch, such as one that runs only on `main`.
  - Push a copy, triggered on a push to that branch, with no secrets and no production calls.
  - Read its log, then delete the branch.
  - Say in the pull request what the trial showed.
- **Describe each new workflow in [CI](ci.md):** what it does, when it runs, and the secrets it needs.

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [github-workflows.meta.md](github-workflows.meta.md). Read it only when changing or questioning a rule here.
