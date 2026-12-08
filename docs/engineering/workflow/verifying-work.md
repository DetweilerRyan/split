# Verifying work

How to check a pull request on its Vercel preview, by hand, when only a deploy can show the change works. Most pull requests need only the [definition-of-done checks](../../../AGENTS.md#definition-of-done) and CI.

## When a pull request needs one

- **Check on the preview when the change depends on something only a deploy has:**
  - a third-party service's real settings or permissions;
  - a Vercel setting or environment variable.

  Local runs and CI have no secrets and no Vercel environment, as [Deployment](../deployment.md#environments) says.

- **List the checks in the description's Verification before running them.** Give each scenario the result it expects, so the check isn't fitted to what it finds.

## Reaching the preview

Reach a preview only through the bypass secret the sandbox proxy adds, as [Sandbox secrets](../../sandbox/secrets.md#vercels-preview-bypass) says. Never ask for the secret, a Vercel token or a Vercel login.

1. **Wait for Vercel to deploy the pushed commit.** `gh pr checks <n>` shows a passing `Vercel` check for it.
2. **Find the preview's address** in Vercel's comment on the pull request. Use the branch's alias, which follows the branch's latest deploy.
3. **Ask the owner to set the bypass secret for that host.** Give them the exact host, the pull request's number and the sandbox's name, `$SANDBOX_NAME`.
4. **Ask the owner for the placeholder the command prints.** The placeholder isn't secret.
5. **Send the placeholder as the `x-vercel-protection-bypass` header to the preview's host only.**
6. **In a browser, add the header with a route that matches the host.** A page also calls third-party services, and they mustn't get the header.
7. **Confirm access first.** The preview's home page answers 200. A 401, or a redirect to Vercel, means the header isn't reaching it.

## Running the checks

- **Run each listed scenario against the preview** through its public pages and endpoints, as a person or an agent would use them.
- **When a scenario checks sync, open the same page in two separate browser contexts.**
- **A subagent may run them.** Give it the scenarios, the address and the placeholder.
- **Ask a subagent to report only what it observed,** with evidence for each result.
- **Use made-up data,** never a real person's.
- **Change nothing in the repository while checking.**
- **Keep scripts and screenshots outside the repository.**

## Recording it

- **Comment on the pull request with the results:**
  - the preview's address and the commit it ran at;
  - each scenario's result, with its evidence;
  - each check that couldn't run, as "not checked", with the reason.
- **Under Verification, give each listed check its result,** and link to the comment.
- **Put each "not checked" result under "For the owner to confirm".** The pull request stays a draft until the owner answers.
- **Check again before marking ready when a later push changes what a scenario covers.** After any other push, say under Verification which commit the check covered.

## When the pull request closes

- **Ask the owner to remove the preview's secret** when the pull request merges or closes. Give them its placeholder and `$SANDBOX_NAME`, for the command in [Sandbox secrets](../../sandbox/secrets.md#vercels-preview-bypass).

## Changing this document

The reasons for these rules and the decisions behind them are in [verifying-work.meta.md](verifying-work.meta.md). Read it only when changing or questioning a rule here.
