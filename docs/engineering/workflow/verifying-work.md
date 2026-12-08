# Verifying work

How to check a pull request on its Vercel preview, by hand, when only a deploy can show the change works. Most pull requests need only the [definition-of-done checks](../../../AGENTS.md#definition-of-done) and CI.

## When a pull request needs one

- **Check on the preview when the change depends on something only a deploy has:**
  - a third-party service's real settings or permissions;
  - a Vercel setting or environment variable;
  - the firewall.

  Local runs and CI use stand-ins for these, as [Deployment](../deployment.md#environments) says.

- **List the checks in the description's Verification before running them.** Give each scenario the result it expects, so the check isn't fitted to what it finds.

## Reaching the preview

Previews are behind Vercel Authentication. Reach one only through the bypass secret the sandbox proxy adds. Never ask for the secret, a Vercel token or a Vercel login.

1. **Find the preview's address** in Vercel's comment on the pull request. Use the branch's alias, which follows the branch's latest deploy.
2. **Ask the owner to set the bypass secret for that host,** as [Sandbox secrets](../../sandbox/secrets.md#vercels-preview-bypass) says, and to give you the placeholder it prints. The placeholder isn't secret.
3. **Send the placeholder as the `x-vercel-protection-bypass` header to the preview's host only.** In a browser, add it with a route that matches the host. A page also calls third-party services, and they mustn't get the header.
4. **Confirm access first.** The preview's home page answers 200. A 401, or a redirect to Vercel, means the header isn't reaching it.

## Running the checks

- **Run each listed scenario against the preview** through its public pages and endpoints, as a person or an agent would use them. Check anything that syncs between two separate browser contexts.
- **A subagent may run them.** Give it the scenarios, the address and the placeholder. Ask it to report only what it observed, with evidence.
- **Use made-up data,** never a real person's.
- **Change nothing in the repository while checking.** Keep scripts and screenshots in the session's scratch directory.

## Recording it

- **Comment on the pull request with the results:**
  - the preview's address and the commit it ran at;
  - each scenario's result, with its evidence;
  - each check that couldn't run, as "not checked", with the reason.
- **Cross out the preview step in the description,** and link to the comment.
- **A push after the check leaves it covering an older commit.** Run it again on the new commit, or say in the description which commit it covered.

## Changing this document

The reasons for these rules and the decisions behind them are in [verifying-work.meta.md](verifying-work.meta.md). Read it only when changing or questioning a rule here.
