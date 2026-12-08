# Sandbox secrets

How to give a Docker Sandbox (`sbx`) a credential for a service without the credential ever entering the sandbox.

## Why the proxy

A token never goes inside the sandbox. Agents there run commands and read untrusted content, so a token in an environment variable, a file, or a command line could leak. `sbx` keeps the real value on the host, and its proxy adds it to outgoing requests.

Run the commands below **on the host**. `<sandbox-name>` is the sandbox's name, available inside it as `$SANDBOX_NAME`; drop `--sandbox` to cover every sandbox. The options are in Docker's [credentials documentation](https://docs.docker.com/ai/sandboxes/configuration/credentials/).

## A built-in service

GitHub, and other services `sbx` knows (`sbx secret set --help` lists them), use `sbx secret set` and need nothing in the code:

```bash
sbx secret set github --sandbox <sandbox-name> -t "$(gh auth token)"
```

Inside the sandbox, `gh auth status` reports "not logged in" even when this works; git and `gh` requests are authenticated by the proxy.

### GitHub token scopes

Give the GitHub token the `read:user` and `user:email` scopes, which `gh auth login` doesn't request by default. The dev container's GitHub extension needs them to find a branch's pull request and to list issues. Without them, its **GitHub Pull Request** output log shows "Your token has not been granted the required scopes".

To add them, run this on the host, then run `sbx secret set github` again:

```bash
gh auth refresh -h github.com -s read:user,user:email
```

Then reload the dev container's window, so the extension picks up the new token.

## Any other service: a custom secret

Any other service needs a [custom secret](https://docs.docker.com/reference/cli/sbx/secret/set-custom/), which `sbx` marks experimental:

```bash
sbx secret set-custom --sandbox <sandbox-name> --host <api.example.com> --env <VARIABLE_NAME> \
  --command '<absolute path to a helper that prints the token>'
```

- **The sandbox sees a placeholder,** not the token: `<VARIABLE_NAME>` holds the value `set-custom` prints.
- **The code must send it in a request header** (for example, `Authorization: Bearer $<VARIABLE_NAME>`) to the `--host` given. The proxy swaps the placeholder for the real token only there; any other host receives the placeholder unchanged.
- **Only new processes see the variable.** A running agent session won't see it until it restarts.
- **Keep the token out of shell history** with `--command`, or `--ref` for a password-manager reference. `-t` and `--value` also work but leave the token in history.
- **Pitfall:** `sbx secret set <name>` with a name that isn't a built-in service stores the secret and lists it, but never injects it.

## Vercel's preview bypass

Previews are behind Vercel Authentication. An agent [verifying work](../engineering/workflow/verifying-work.md) reaches one through the project's bypass secret, which the proxy adds to its requests.

1. **Create the secret once,** in the Vercel project's Settings, under Deployment Protection, as a Protection Bypass for Automation.
2. **Set it for one preview's host,** on the host, with a command that prints the secret:

   ```bash
   sbx secret set-custom --sandbox <sandbox-name> --host <preview host> --header x-vercel-protection-bypass --env VERCEL_PROTECTION_BYPASS --command '<command that prints the secret>'
   ```

   - **Give an exact host,** the branch's preview alias, never a wildcard such as `*.vercel.app`. A wildcard would also send the secret to other Vercel sites.
   - **Have the command read the secret from a credential store,** such as PowerShell's `Get-Secret -AsPlainText`. Or pass `--ref` with a 1Password `op://` reference instead of `--command`.
   - **Never write the secret into a script or a file.**

3. **Give the agent the placeholder it prints.** `sbx secret ls --host <preview host>` shows it again. A running session doesn't see the variable, but sending the placeholder works without it.
4. **Remove the host's secret once its branch merges.** Each host gets its own secret and placeholder, so they build up otherwise:

   ```bash
   sbx secret rm --sandbox <sandbox-name> --placeholder <placeholder>
   ```

## Secrets this repository uses

| Service               | Kind                        | Details                                                                                                                                                                                                                                                                                                                                                                                                    |
| :-------------------- | :-------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub                | built-in                    | git push, `gh`, and the [dev container](../../.devcontainer/README.md#what-it-sets-up)'s Git and GitHub extension, through the proxy                                                                                                                                                                                                                                                                       |
| Vercel                | GitHub Actions secret       | `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, and `VERCEL_TEAM_ID` when the project belongs to a team, for [the Firewall workflow](../../.github/workflows/firewall.yml). Make the token project-scoped, with an expiry. Set all three in the `vercel-firewall` environment, set up as [GitHub workflows](../engineering/github-workflows.md#security) says. They never enter a sandbox.                            |
| Vercel preview bypass | custom secret               | The project's Protection Bypass for Automation secret, sent as `x-vercel-protection-bypass` to one preview's host, as [above](#vercels-preview-bypass). It never enters a sandbox.                                                                                                                                                                                                                         |
| Liveblocks            | Vercel environment variable | `LIVEBLOCKS_SECRET_KEY`, which the MCP route creates rooms with, and the token route issues browsers' tokens with. Set it in Vercel's Production environment from the production Liveblocks project, and in Preview from a separate free Liveblocks dev project, so test rooms don't use production's quotas. Mark it sensitive. It never enters a sandbox: local runs use the dev server's `sk_localdev`. |

Browsers hold no Liveblocks key: the token route issues each a token for the room it opens ([README](../../README.md#liveblocks-sync)). The dev server's `sk_localdev`, which [`.env.development`](../../.env.development) holds, is not a secret.
