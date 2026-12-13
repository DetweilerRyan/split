# Deployment

How SplitSmart's environments differ, and what a build checks before it deploys. More will go here as it's decided.

## Environments

- **Local runs and CI** build and test with no secrets and no `VERCEL_ENV`. They use Liveblocks' dev server.
- **Previews and production** are Vercel deploys. Vercel sets `VERCEL_ENV` to `preview` or `production`, and gives the build that environment's variables. It sets `VERCEL_ENV` only while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Keep local and CI builds running without secrets.** Skip only the checks that need a secret there, and keep every other check.

Which Liveblocks project each Vercel environment uses is in [Sandbox secrets](../sandbox/secrets.md).

## Which branches deploy

[`vercel.json`](../../vercel.json)'s `git.deploymentEnabled` deploys `main` to production, and each branch named `preview/<name>` as a preview. No other branch deploys. [Verifying work](../delivery/verifying-work.md#getting-a-preview) says how to get a preview.

- **Keep `main` deploying when you change the patterns.** A branch deploys when any pattern that matches it is `true`.

## Storybook on previews

A preview serves the app's [Storybook](stories.md) beside the app, at `/storybook/index.html` on the preview's host. [`vercel.json`](../../vercel.json)'s `buildCommand` runs `npm run build:vercel`, which builds Storybook into `public/storybook/` before `next build` when `VERCEL_ENV` is `preview`.

- **Keep Storybook out of production, local builds and CI.** Only a preview's build writes it, and every `build:vercel` deletes an older copy first. `.gitignore` lists `public/storybook/`.
- **Give its address with `index.html`.** `/storybook/` redirects to `/storybook`, which isn't found.
- **Don't let `next.config.ts` or a `proxy.ts` rewrite, redirect or block `/storybook/` and what's under it.** Storybook loads its files by paths relative to its page.

## The environment's variables

These rules apply [Fail fast](error-handling.md#fail-fast) to settings. How the app reads and checks each variable is in [Types and schemas](types-and-schemas.md#the-environment).

- **Fail `next build` on any public variable that's set but malformed.**
- **Fail a Vercel production or preview build whose server variables are missing or malformed,** or that lacks `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets itself while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Check the server variables again when the server reads them,** since local and CI builds skip that check. A route then answers with an error, and logs which variable is wrong.

## Changing this document

The reasons for these rules and the decisions behind them are in [deployment.meta.md](deployment.meta.md). Read it only when changing or questioning a rule here.
