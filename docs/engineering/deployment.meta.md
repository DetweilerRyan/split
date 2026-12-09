# Deployment: reasons and sources

Why [deployment.md](deployment.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner proposed on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498158674), 2026-12-07, with [error-handling.md](error-handling.md) holding the principle it applies. The reasons for that split are in [error-handling.meta.md](error-handling.meta.md#the-document).

## Environments

- **Why local and CI builds have no secrets:** the [sandbox secrets](../sandbox/secrets.md) rules keep the Liveblocks secret key out of sandboxes, and CI builds without it. Both must still build and test.

## The environment's variables

- **Why the Vercel check,** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908): the owner said "there's no reason for the app to succesffuly deploy if it can't function."
- **Why the build, not the first request:** Vercel builds with the same variables the functions run with, and a changed variable needs a redeploy. A failed build stops the deploy before it takes traffic.
- **Why `VERCEL_ENV`:** Vercel sets it to `production` or `preview` on its own builds, so no variable of our own is needed. A `SPLIT_ENV` naming the deployment was recommended against on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050), and the owner accepted that.
- **A deploy without `VERCEL_PROJECT_PRODUCTION_URL` fails its build too,** the owner's guard on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7541252362). The home page shows the MCP server's address on that host, so without the check a deploy could show `http://localhost:3000/api/mcp`. `checkDeployedEnv()` checks it with the server's environment, by `VERCEL_ENV`, and names every missing variable in one error.
- **Both checks need "Enable access to System Environment Variables" on,** the owner's decision on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7541547620): accept the gap and document it.
  - **The gap:** Vercel's [system environment variables page](https://vercel.com/docs/environment-variables/system-environment-variables) describes `VERCEL` as "An indicator to show that system environment variables have been exposed to your project's Deployments". So with the setting off, `VERCEL`, `VERCEL_ENV` and `VERCEL_PROJECT_PRODUCTION_URL` all go missing together. The build then looks like a local one, and neither the secret check nor the host check runs.
  - **Why accept it:** the same page says that with the setting off, "Skew Protection will also be disabled". The secret check from #243 already relied on the setting. README's deploy section says to keep it on.
- **Checked on Vercel:** #243's preview built with the check and its sensitive secret key. That showed Vercel gives the build sensitive variables.
- **What would reopen it:** a host other than Vercel, which wouldn't set `VERCEL_ENV`. Or a setting that can change without a redeploy, which a build can't check.
