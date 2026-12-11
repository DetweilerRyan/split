# Verifying work: reasons

Why [Verifying work](verifying-work.md) is as it is. Read this only when changing or questioning a rule. Following the procedure needs nothing from this file.

## Why checks by hand

- **Asked for by the owner in a Claude Code session,** on 2026-12-08. #243 left a preview check for the owner: open a room from the MCP tool and from an `/ingest` link, and check each syncs. The owner asked: "are you able to spin up a subagent to test the mcp server and perform the 'On the preview, after deploying' check yourself." A subagent ran it, and [its results](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500811809) were the first run of this procedure.
- **The owner then asked how to document it,** and chose checks by hand over CI: "i'm not sure i want to do it in ci though? how can ci make calls to the mcp server the way an agent would?"
- **Options not taken:**
  - **Running the end-to-end scenarios against each preview in CI.** On 2026-12-08, the scenarios already called the MCP server through an MCP client library, as an agent's client does, so CI could. It would need the bypass secret as a GitHub secret, and a decision on whether a failure blocks the merge. It was already deferred to [#56](https://github.com/DetweilerRyan/split/issues/56), as [the end-to-end testing sidecar](../engineering/testing/end-to-end-testing.meta.md) records.
  - **A model-driven eval:** a model reads a receipt and calls the tool. That tests whether the instructions lead a model to the right call, not whether a deploy works. Its results vary, and it needs an API key in CI.
  - **Reopen when** preview checks become frequent enough that running them by hand costs more than a CI job would.

## Why a check is optional

- **Asked for by the owner in a Claude Code session,** on 2026-12-09, after [#283](https://github.com/DetweilerRyan/split/pull/283)'s review said it needed a preview check. In the owner's words: "veryifying-work should only have the check on vercel preview as an option not a requirement". [#288](https://github.com/DetweilerRyan/split/issues/288) records it.
- **What it replaced:** a change that depended on something only a deploy has needed a check on the preview. A check that couldn't run became "not checked", and kept the pull request a draft until the owner answered.
- **The description still says when a change depends on a deploy,** and offers a check. The owner can then ask for one, and the author may run one unasked.
- **Only a listed check blocks ready.** A listed check was chosen to run, so one that couldn't run still needs the owner's answer. An offered check was never chosen. A change that wasn't checked says so, and that doesn't hold it back.
- **The offer goes under Verification, without scenarios.** "For the owner to confirm" holds questions that must be answered before ready, so an offer there would make the check required again. Scenarios mark a check as listed, so an offer with them would block ready too.
- **Only a change that depends on a deploy says it wasn't checked on a preview.** Every other pull request's Verification would otherwise carry the same line. The issue's wording sits under that condition too.
- **The earlier reasons below still apply** to a check that runs: how it reaches the preview, and how it's run and recorded.
- **Reopen when** a change merged without a preview check breaks on a deploy in a way a check would have caught.

## Getting a preview

- **A preview needs a `preview/` branch,** since the owner chose on [#329](https://github.com/DetweilerRyan/split/issues/329), in a Claude Code session on 2026-12-10, to stop Vercel deploying every branch. [deployment.meta.md](../engineering/deployment.meta.md#which-branches-deploy) gives the reasons and the Vercel docs relied on. The issue's words: "push the branch as `preview/<name>`, or redeploy from Vercel's dashboard."
- **Pushing `HEAD:preview/<name>`** leaves the pull request's own branch as it is. A pull request can't move to a branch of another name.
- **`--force-with-lease` after a rebase:** the `preview/` branch's old commit isn't an ancestor of the rebased one, so a plain push is refused. Found by the review round on [#332](https://github.com/DetweilerRyan/split/pull/332).
- **An empty commit when a push doesn't deploy** is unconfirmed. Vercel's docs don't say whether pushing a commit it has already built to a new branch deploys it again.
- **Deleting the `preview/` branch afterwards** keeps the branch list to work in progress. Its deployments stay in Vercel.
- **Asking the owner for the alias** when Vercel hasn't commented: Vercel comments on a pull request whose branch it deployed. A `preview/` branch with no pull request may get no comment, and Vercel's docs don't say how its alias writes the `/`.

## Reaching the preview

- **Through the proxy, never with a credential in the sandbox,** as [Sandbox secrets](../sandbox/secrets.md#why-the-proxy) and `AGENTS.md`'s boundaries say.
- **The header goes to the preview's host only.** The first run added it with a browser route matching the host, so third-party services the page calls never received it. The placeholder is harmless elsewhere, but a host the proxy matches would get the real secret.
- **One entry, re-pointed at each preview,** as the owner chose on [#246](https://github.com/DetweilerRyan/split/pull/246#issuecomment-7504774908). Each branch's preview has its own address, and the proxy adds the secret only for hosts an entry lists.
  - **Re-pointing replaces the host:** Docker's [`set-custom` reference](https://docs.docker.com/reference/cli/sbx/secret/set-custom/) says "Use an explicit --placeholder to change a mapping." So one entry keeps one placeholder and one variable, and no old host keeps a working secret.
  - **The cost:** one preview at a time.
  - **Whether sbx asks for the secret again on re-pointing** isn't documented. The procedure says to enter it if asked.
- **No wildcard on `vercel.app`:** the same page says "'*' matches a single label". [Docker's network rules](https://docs.docker.com/reference/cli/sbx/policy/allow/network/) reject "any other pattern outside these forms", so `split-git-*-…` isn't an option. Vercel allocates `.vercel.app` names "on a first-come, first-served basis", so even a suffix-matching pattern could reach a host someone else controls.
- **Option not taken: Vercel's [Preview Deployment Suffix](https://vercel.com/docs/deployments/preview-deployment-suffix).** It serves every preview under a domain the owner controls, so one `*.preview.<domain>` entry would cover them all. It's on Pro and Enterprise only, at $100 a month on Pro. Reopen if the project moves to Pro.
- **`--header` is named explicitly.** The same page says the proxy replaces the placeholder "in the request headers named by --header, and in no others", and its default list leaves out `x-vercel-protection-bypass`. The first run's secret was set without `--header` and still worked. The explicit flag doesn't depend on that.

- **The firewall isn't on the list of what a check covers.** Vercel says the bypass lets through ["requests that the Vercel Firewall normally blocks"](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation). So a check by hand may never reach the firewall's rules. An independent review on [#246](https://github.com/DetweilerRyan/split/pull/246) found this, and the owner chose to drop it. Checking the rules belongs with #56's runs.
- **The per-pull-request entries it replaced:** a second review on #246 found that a new host with the same variable makes a new entry. Docker says "Each nonempty --env name must remain unique within its scope". The fix then gave each pull request its own variable, and a removal step. Re-pointing one entry made both unnecessary.
- **The prompt first:** Docker's [credentials page](https://docs.docker.com/ai/sandboxes/configuration/credentials/) says "Use the prompt or standard input instead" of a value on the command line. The secret then lives only in sbx's store. The first version suggested a helper reading PowerShell's `Get-Secret`, which comes from a separate module and prompts for its vault's password by default.
- **A secret only for agents' checks.** The preview runs the branch's own code, and Vercel sets one secret in every deployment as `VERCEL_AUTOMATION_BYPASS_SECRET`. Vercel's page says "you can choose which one", so the agents' secret isn't it.
- **The risk that remains:** the proxy sends the real secret to the preview, which runs the branch's code. Code that echoed the request's headers back would show it to the agent. Vercel's page says a secret works "on all deployments in a project until the secret is revoked", so revoking is the remedy.

## Running and recording

- **Scenarios written before the check** keep it honest: one chosen after seeing the preview tends to confirm what it found.
- **"Only what it observed"** comes from the first run's brief. A subagent's report reads as confidently when it's wrong, so it gives the evidence for each result.
- **The comment names the commit** because a check covers one deploy. A later push can change what it covered.
- **Waiting for the `Vercel` check** ties the check to a commit. The branch's alias follows the latest deploy, so a check run before it finishes may test the previous commit.
- **A fresh check only when a push changes what a scenario covers:** submitting work's ready condition asks that the check passed. A push that changes only other files leaves the check's result true.
