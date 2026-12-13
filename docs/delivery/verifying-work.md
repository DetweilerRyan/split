# Verifying work

How to offer and run a check of a pull request on its Vercel preview, by hand. A preview check is an option: a pull request needs only the [definition-of-done checks](../../AGENTS.md#definition-of-done), unless its description lists one.

## When to offer one

- **Say in the description's Verification when the change depends on something only a deploy has:**
  - a third-party service's real settings or permissions;
  - a Vercel setting or environment variable.

  Local runs and CI have no secrets and no Vercel environment, as [Deployment](../engineering/deployment.md#environments) says.

- **Offer a preview check for such a change under Verification, without scenarios.** The offer needs no answer before the pull request is marked ready.
- **When no check runs on such a change, say so under Verification.** That isn't a "not checked" result, so it doesn't keep the pull request a draft.
- **Run a check when the owner asks for one, or when you judge it worth reaching the preview.**
- **Once a check will run, list its scenarios in the description's Verification before running it.** Give each scenario the result it expects, so the check isn't fitted to what it finds.

## Getting a preview

Vercel deploys a preview only for a branch named `preview/<name>`, as [Deployment](../engineering/deployment.md#which-branches-deploy) says.

- **Push the commit to check as `preview/<name>`,** naming it after the branch's topic:

  ```bash
  git push origin HEAD:preview/<name>
  ```

- **Or ask the owner to deploy the branch from Vercel's dashboard,** by redeploying or with Create Deployment.
- **Push to `preview/<name>` again after each push you want the preview to follow.** After a rebase, push with `--force-with-lease`:

  ```bash
  git push --force-with-lease origin HEAD:preview/<name>
  ```

- **If a push of a commit Vercel has already seen doesn't deploy, push an empty commit.** This is unconfirmed: Vercel's docs don't say whether it deploys a commit twice.

  ```bash
  git commit --allow-empty -m "Deploy a preview"
  git push origin HEAD:preview/<name>
  ```

- **Delete the `preview/` branch once its checks are done:** `git push origin --delete preview/<name>`.

## Reaching the preview

Reach a preview only through the bypass secret the sandbox proxy adds, as [Sandbox secrets](../sandbox/secrets.md#vercels-preview-bypass) says. Never ask for the secret, a Vercel token or a Vercel login.

1. **Wait for Vercel to deploy the pushed commit.** `gh pr checks <n>` shows a passing `Vercel` check for it.
2. **Find the preview's address** in Vercel's comment on the pull request. Use the branch's alias, which follows the branch's latest deploy. If there is no comment, ask the owner for the `preview/` branch's alias, which Vercel's dashboard shows.
3. **Ask the owner to point the bypass entry at that host.** Give them the exact host and the sandbox's name, `$SANDBOX_NAME`.
4. **Ask the owner for the entry's placeholder** if you don't have it. It doesn't change when the entry is re-pointed, and it isn't secret.
5. **Send the placeholder as the `x-vercel-protection-bypass` header to the preview's host only.**
6. **In a browser, add the header with a route that matches the host.** A page also calls third-party services, and they mustn't get the header.
7. **Confirm access first.** The preview's home page answers 200. A 401, or a redirect to Vercel, means the header isn't reaching it.
8. **Open Storybook at `/storybook/index.html` on the same host,** to check a component's stories, as [Deployment](../engineering/deployment.md#storybook-on-previews) says. The same header reaches it.

## Running the checks

- **Finish one preview's checks before asking for the entry to be re-pointed at another.** It reaches one preview at a time.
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
- **Put each listed check's "not checked" result under "For the owner to confirm".** The pull request stays a draft until the owner answers.
- **Check again before marking ready when a later push changes what a listed scenario covers.** After any other push, say under Verification which commit the check covered.

## Changing this document

The reasons for these rules and the decisions behind them are in [verifying-work.meta.md](verifying-work.meta.md). Read it only when changing or questioning a rule here.
