# Verifying work: reasons

Why [Verifying work](verifying-work.md) is as it is. Read this only when changing or questioning a rule. Following the procedure needs nothing from this file.

## Why checks by hand

- **Asked for by the owner on #243,** on 2026-12-08. #243 left a preview check for the owner: open a room from the MCP tool and from an `/ingest` link, and check each syncs. The owner asked: "are you able to spin up a subagent to test the mcp server and perform the 'On the preview, after deploying' check yourself." A subagent ran it, and [its results](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500811809) were the first run of this procedure.
- **The owner then asked how to document it,** and chose checks by hand over CI: "i'm not sure i want to do it in ci though? how can ci make calls to the mcp server the way an agent would?"
- **Options not taken:**
  - **Running the end-to-end scenarios against each preview in CI.** The scenarios already call the MCP server through an MCP client library, as an agent's client does, so CI could. It would need the bypass secret as a GitHub secret, and a decision on whether a failure blocks the merge. It was already deferred to [#56](https://github.com/DetweilerRyan/split/issues/56), as [the end-to-end testing sidecar](../testing/end-to-end-testing.meta.md) records.
  - **A model-driven eval:** a model reads a receipt and calls the tool. That tests whether the instructions lead a model to the right call, not whether a deploy works. Its results vary, and it needs an API key in CI.
  - **Reopen when** preview checks become frequent enough that running them by hand costs more than a CI job would.

## Reaching the preview

- **Through the proxy, never with a credential in the sandbox,** as [Sandbox secrets](../../sandbox/secrets.md#why-the-proxy) and `AGENTS.md`'s boundaries say.
- **The header goes to the preview's host only.** The first run added it with a browser route matching the host, so third-party services the page calls never received it. The placeholder is harmless elsewhere, but a host the proxy matches would get the real secret.
- **One host per branch:** Docker's [`set-custom` reference](https://docs.docker.com/reference/cli/sbx/secret/set-custom/) says "'*' matches a single label". No pattern matches only this project's previews, so a wildcard such as `*.vercel.app` would send the secret to any Vercel site the placeholder reached.
- **`--header` is named explicitly.** The same page says the proxy replaces the placeholder "in the request headers named by --header, and in no others", and its default list leaves out `x-vercel-protection-bypass`. The first run's secret was set without `--header` and still worked. The explicit flag doesn't depend on that.

- **The firewall isn't on the list of what a check covers.** Vercel says the bypass lets through ["requests that the Vercel Firewall normally blocks"](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation). So a check by hand may never reach the firewall's rules. An independent review on [#246](https://github.com/DetweilerRyan/split/pull/246) found this, and the owner chose to drop it. Checking the rules belongs with #56's runs.
- **Each host gets its own secret.** Docker's `set-custom` updates a secret only when its hosts and variable match, so each branch's host adds another. Removing it after the merge keeps old hosts from holding a working secret.
- **The helper reads a credential store.** Docker's [credentials page](https://docs.docker.com/ai/sandboxes/configuration/credentials/) recommends `--ref` or a prompt over a token in shell history. A script holding the secret would leave it on disk in plain text.

## Running and recording

- **Scenarios written before the check** keep it honest: one chosen after seeing the preview tends to confirm what it found.
- **"Only what it observed"** comes from the first run's brief. A subagent's report reads as confidently when it's wrong, so it gives the evidence for each result.
- **The comment names the commit** because a check covers one deploy. A later push can change what it covered.
- **Waiting for the `Vercel` check** ties the check to a commit. The branch's alias follows the latest deploy, so a check run before it finishes may test the previous commit.
- **A fresh check only when a push changes what a scenario covers:** submitting work's ready condition asks that the check passed. A push that changes only other files leaves the check's result true.
