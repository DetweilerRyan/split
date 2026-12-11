# Deployment: reasons and sources

Why [deployment.md](deployment.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner proposed on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498158674), 2026-12-07, with [error-handling.md](error-handling.md) holding the principle it applies. The reasons for that split are in [error-handling.meta.md](error-handling.meta.md#the-document).

## Environments

- **Why local and CI builds have no secrets:** the [sandbox secrets](../sandbox/secrets.md) rules keep the Liveblocks secret key out of sandboxes, and on 2026-12-08 CI built without it. Both must still build and test.

## Which branches deploy

- **Decided by the owner** on [#329](https://github.com/DetweilerRyan/split/issues/329), in a Claude Code session on 2026-12-10. Hobby allows 100 deployments a day, and a preview for every push used them up daily. An Ignored Build Step doesn't help: a skipped build still counts, as [Vercel's project settings](https://vercel.com/docs/project-configuration/project-settings.md) say.
- **The setting,** on 2026-12-10: `{"**": false, "main": true, "preview/**": true}`. What it relies on, from Vercel's [Git configuration](https://vercel.com/docs/project-configuration/git-configuration) page, last updated 2026-08-25 and read 2026-12-10:
  - **Unlisted branches deploy:** "By default, any unspecified branch is set to `true`." So `"**": false` is needed to stop every other branch.
  - **Globs are minimatch:** "Use [minimatch syntax](https://github.com/isaacs/minimatch) to define behavior for multiple branches."
  - **Overlapping keys:** "If a branch matches multiple rules and at least one rule is `true`, a deployment will occur." So `main` and `preview/<name>`, which also match `"**"`, still deploy. Key order doesn't matter.
- **What the page doesn't say,** so it was checked against minimatch 10.2.5 locally, with its default options:
  - **How `*` and `**` treat `/`.** `**` matched `main`, `preview/a`, `preview/a/b` and `dependabot/npm_and_yarn/x`. `*` didn't match a name with `/`, so `"*": false` would have left `docs/x` deploying. `preview/**` matched `preview/a` and `preview/a/b`, but not `preview` alone.
  - **A branch starting with `.`** isn't matched by `**` under the default options, so it would deploy. Git allows such names, but this repository's `<kind>/<topic>` names never start with one.
  - **Which options Vercel passes to minimatch.** The page doesn't say. A first `preview/` push is the check: [Verifying work](../delivery/verifying-work.md#reaching-the-preview) waits for its `Vercel` check.
  - **Whether the setting applies to the production branch.** The page doesn't say. `"main": true` keeps `main` deploying either way.
- **Deploying from the dashboard:** Vercel's [Git page](https://vercel.com/docs/git) says "You can initiate new deployments directly from the Vercel Dashboard using a Git reference", with a "Create Deployment" button taking a commit SHA or a branch. Its docs don't say whether `git.deploymentEnabled` stops one. The decision names redeploying from the dashboard; Create Deployment is named too, since a branch that never deployed has nothing to redeploy.
- **The `preview/` alias:** Vercel's [generated URLs page](https://vercel.com/docs/deployments/generated-urls) gives the branch alias as `<project-name>-git-<branch-name>-<scope-slug>.vercel.app`, and says Vercel truncates a label over 63 characters. It doesn't say how `/` in a branch name is written, so the procedure asks the owner for the alias when Vercel hasn't commented on the pull request.
- **What would reopen it:** a paid plan, or a deployment limit that previews on every pull request fit within.

## The environment's variables

- **Why the Vercel check,** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908): the owner said "there's no reason for the app to succesffuly deploy if it can't function."
- **Why the build, not the first request:** Vercel builds with the same variables the functions run with, and a changed variable needs a redeploy. A failed build stops the deploy before it takes traffic.
- **Why `VERCEL_ENV`:** Vercel sets it to `production` or `preview` on its own builds, so no variable of our own is needed. A `SPLIT_ENV` naming the deployment was recommended against on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050), and the owner accepted that.
- **A deploy without `VERCEL_PROJECT_PRODUCTION_URL` fails its build too,** the owner's guard on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7541252362). On 2026-12-09, the home page showed the MCP server's address on that host, so without the check a deploy could show `http://localhost:3000/api/mcp`. `checkDeployedEnv` checked it with the server's environment, by `VERCEL_ENV`, and named every missing variable in one error.
- **Both checks need "Enable access to System Environment Variables" on,** the owner's decision on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7541547620): accept the gap and document it.
  - **The gap:** Vercel's [system environment variables page](https://vercel.com/docs/environment-variables/system-environment-variables) describes `VERCEL` as "An indicator to show that system environment variables have been exposed to your project's Deployments". So with the setting off, `VERCEL`, `VERCEL_ENV` and `VERCEL_PROJECT_PRODUCTION_URL` all go missing together. On 2026-12-09, the build then looked like a local one, and neither the secret check nor the host check ran.
  - **Why accept it:** the same page says that with the setting off, "Skew Protection will also be disabled". On 2026-12-09, the secret check from #243 already relied on the setting. README's deploy section says to keep it on.
- **Checked on Vercel by 2026-12-08:** #243's preview built with the check and its sensitive secret key. That showed Vercel gives the build sensitive variables.
- **What would reopen it:** a host other than Vercel, which wouldn't set `VERCEL_ENV`. Or a setting that can change without a redeploy, which a build can't check.
