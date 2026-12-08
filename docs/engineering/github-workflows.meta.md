# GitHub workflows: reasons and sources

Why the rules in [GitHub workflows](github-workflows.md) are as they are. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

## Origin

The owner asked for this document on 2026-12-03, on [#239](https://github.com/DetweilerRyan/split/pull/239) ([comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7381760154)). Its security and pinning rules moved here from [CI](ci.md), with their reasons from [ci.meta.md](ci.meta.md). CI keeps the rules for this repository's own workflows.

## What goes in the YAML

- **Logic goes in scripts.** GitHub's own docs on [adding scripts](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/add-scripts) show both ways and prefer neither. Practitioners keep the YAML as orchestration and move real logic into scripts that can run and be tested outside a workflow:
  - [wright #338](https://github.com/wrightkit/wright/issues/338) draws the line at triggers, permissions and wiring. It calls moving trivial one-liners "a non-goal".
  - [Minimalist GitHub Actions](https://stategraph.com/blog/github-actions-should-do-less) and [Refactoring your GitHub Actions workflow into a script](https://blog.elantha.com/refactor-github-actions-workflow-into-a-script) argue the same.
  - [armcknight/workflows #9](https://github.com/armcknight/workflows/pull/9) is an example refactor.
- **The case behind it:** the Firewall workflow's check step was a recursive jq comparison, written inline. It was tested only by hand, and by reviewers' mock responses, never in the repository. The owner asked on 2026-12-03 to move it into `scripts/check-firewall-config.sh`, with tests.
- **Production calls stay in the YAML.** A script that made the firewall's GET and PUT could apply the production firewall from anyone's machine. In the workflow, the environment, the `main`-only job and `harden-runner` guard it.
- **Every program a script's tests run must exist wherever they run.** The dev container's `node:26-bookworm` image has no jq, so its Dockerfile installs Debian's. The check script was run under jq 1.6 (Debian bookworm) and 1.8.2 (the sandbox) on 2026-12-03, with the same results.
- **`${{ }}` through `env:`:** GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) calls an intermediate environment variable "the preferred approach to handling untrusted input".

## Security

- **Full commit SHAs.** GitHub's [security hardening guide](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions#using-third-party-actions) calls pinning to a full-length SHA "the only way to use an action as an immutable release". A tag can be moved to other code.
- **The secrets live in an environment only `main` may use,** not as repository secrets. Every branch's workflows can read a repository secret, including a branch an agent pushes. A Vercel token that isn't scoped to one project reaches every project in its team, or the whole account. An independent review of [#239](https://github.com/DetweilerRyan/split/pull/239) found this, and the owner chose to fix it on 2026-12-03.
- **The job also runs only on `main`,** so a run started by hand can't apply another branch's file to production.
- **Secrets only in the steps that use them:** the fifth independent review of #239 found the Firewall job's secrets reached `harden-runner` and `actions/checkout`, which didn't need them.
- **`pull_request_target` and `workflow_run`:** zizmor's `dangerous-triggers` audit flags both, and OpenSSF Scorecard's [Dangerous-Workflow check](https://github.com/ossf/scorecard/blob/main/docs/checks.md) rates them critical.
- **Research behind these rules,** done on 2026-12-03 at the owner's request:
  - GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) says anyone with write access can read every repository secret. Its [least-privilege post](https://github.blog/security/application-security/implementing-least-privilege-for-secrets-in-github-actions/) recommends an environment secret, with deployment limited to `main`.
  - GitHub's [environments page](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) says a run creates a missing environment, with no protection. So the owner creates it first.
  - zizmor's [audits](https://docs.zizmor.sh/audits/) flag secrets in a job without an environment (`secrets-outside-env`). They also flag a checkout that keeps its Git credential (`artipacked`), hence `persist-credentials: false`.
- **Not taken, for now:**
  - **Required reviewers on the environment:** the owner is the only reviewer, and every run applies `main`'s reviewed file anyway.
  - **CODEOWNERS for the workflows:** the owner already merges every pull request.

## Tools

- **zizmor and `harden-runner` were approved by the owner on 2026-12-03,** [recorded on #239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7366869527).
  - **zizmor v1.32.0** (published 2026-11-02) runs from its image, pinned by digest, so CI and the sandbox run the same build. The sandbox kit already allows `ghcr.io`. Its own job is needed because the Definition of done job's container has no Docker. The default persona suppresses one finding: the Playwright image is pinned by tag, which [Updating what CI runs](ci.md#updating-what-ci-runs) keeps equal to the npm version.
  - **zizmor's online audits run in CI only.** CI gives it the job's read-only token, so it checks each pinned SHA against its tag. A sandbox's `GH_TOKEN` is a placeholder the proxy swaps, which zizmor's container can't use, so there it runs only the offline audits.
  - **`harden-runner` v2.23.0** (published 2026-11-18) blocks the Firewall job's network, except Vercel's API and GitHub. A throwaway trial run on 2026-12-03 found the checkout and Vercel's API reachable and `example.com` blocked. `disable-telemetry` stops it sending the job's network and process details to StepSecurity; it requires block mode. Its setup still sends StepSecurity the repository's name and the run's ID. Its free tier covers public repositories on GitHub-hosted runners only, which this repository is.
- **Images carry their version tag before the digest.** The [distribution reference grammar](https://github.com/distribution/reference/blob/main/reference.go) allows `name:tag@digest`, and Docker pulls by the digest. So the version is read from `package.json`, not copied into a document. On 2026-12-08, actionlint's digest with a made-up `9.9.9` tag still ran 1.7.12. zizmor's `1.32.0` tag resolved to its pinned digest, checked with `docker buildx imagetools inspect` the same day.

## Checking a workflow

- **SC2086 on a list of words is fixed with an array.** [#241](https://github.com/DetweilerRyan/split/issues/241) added actionlint, which runs shellcheck on each `run:` script. Its first finding, SC2086 on the `Tooling tests` path filter, was first suppressed, then fixed with an array, as [SC2086's page](https://www.shellcheck.net/wiki/SC2086) suggests: "you should have used an array".
- **The array reads the whole value, with `-d ''`.** Bash's `help read` says it "Reads a single line", and [SC2206's page](https://www.shellcheck.net/wiki/SC2206) gives `read -r -a` only for a single line, and `mapfile -t` for one item per line. A folded `>-` value keeps a line break at a blank or more-indented line ([YAML 1.2.2 §6.5](https://yaml.org/spec/1.2.2/#65-line-folding)). So one mis-indented path in the `Tooling tests` filter would have dropped every path after it, with the step still green. The second independent review of [#255](https://github.com/DetweilerRyan/split/pull/255) found this. With `-d ''`, `read` exits 1 at the end of its input, hence `|| true` under `bash -e`.
- **A suppression covers only a simple command,** as `AGENTS.md`'s definition of done asks of any disabled rule. shellcheck's [directive docs](https://github.com/koalaman/shellcheck/wiki/Directive) say a directive is "scoped to the command that follows it", and its example applies one to a whole `if`. An independent review of [#255](https://github.com/DetweilerRyan/split/pull/255) found the first suppression, placed before `if`, also passed an unquoted `$X` in the `else` branch. A directive can't go inside the condition instead (SC1126).
- **The trial branch:** `harden-runner`'s block mode could only be tested in Actions. On 2026-12-03 a throwaway `trial/harden-runner` branch ran a copy with no secrets, and was deleted after. [#239](https://github.com/DetweilerRyan/split/pull/239) reports what it showed.
