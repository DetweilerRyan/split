# Deployment

How SplitSmart's environments differ, and what a build checks before it deploys. More will go here as it's decided.

## Environments

- **Local runs and CI** build and test with no secrets and no `VERCEL_ENV`. They use the data service running on the machine, which [`npm run data-service`](../../README.md#running-the-app) and the end-to-end tests start.
- **Previews and production** are Vercel deploys. Vercel sets `VERCEL_ENV` to `preview` or `production`, and gives the build that environment's variables. It sets `VERCEL_ENV` only while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Leave `NEXT_PUBLIC_TAP_GUARD` unset everywhere but the end-to-end tests' build,** which turns the tap guard off, as [End-to-end testing](testing/end-to-end-testing.md#how-the-conventions-apply) says. A Vercel build fails when it's `off`.
- **Keep local and CI builds running without secrets.** Skip only the checks that need a secret there, and keep every other check.

Which deployment of the data service each Vercel environment uses is [below](#the-data-service), and its keys are in [Sandbox secrets](../sandbox/secrets.md).

## The data service

Rooms sync through [the data service](../../convex/README.md), which Convex hosts. Every Vercel build runs `npm run build:vercel`, which is Convex's `convex deploy`. It finds the deployment, builds the app against that deployment's address, then pushes `convex/` to it. Vercel puts the build live only after all of that succeeds.

- **Leave `CONVEX_DEPLOY_KEY` and `CONVEX_DEPLOY_CONFIG` in Vercel as they are, and give Vercel no key by hand.** The Convex project was made through Vercel's Marketplace, which set both. A build without a key fails.
- **Run `convex deploy` with `CONVEX_DEPLOY_CONFIG` unset, as `build:vercel` does,** so that it reads `CONVEX_DEPLOY_KEY`.
  - Wrong: taking `env -u CONVEX_DEPLOY_CONFIG` out of `build:vercel` to tidy it. The deploy then asks Vercel for a token, and fails if Vercel refuses it.
- **Give a key you must make by hand the `deployment:deploy` permission alone.** A build only runs `convex deploy`.
  - **Put a production deploy key in Vercel's Production environment, and a preview deploy key in Preview,** so test rooms stay out of production's data.
  - **Mark it sensitive.**
- **Production deploys to the Convex project's production deployment,** and each preview to a deployment of its own, named after its branch. The deploy key says which.
- **Never set `NEXT_PUBLIC_CONVEX_URL` in Vercel.** The deploy step gives the build its own deployment's address.
- **A preview's Convex deployment is deleted after 5 days,** or 14 on a paid plan, as [Convex's documentation](https://docs.convex.dev/production/multiple-deployments) said on 2026-12-24. An older preview then opens no room until it's redeployed.
- **Every phone with a room showing calls the data service every 10 seconds,** to stay on the room's list: about 8,640 calls a day for each. Convex's free plan allowed 1,000,000 function calls a month on 2026-12-24, as its [limits](https://docs.convex.dev/production/state/limits) said, which is about 115 days of one phone.
- **`CONVEX_DEPLOY_KEY` is also in the running app's environment,** since Vercel gives a function every variable of its environment. The app never reads it.

## Which branches deploy

[`vercel.json`](../../vercel.json)'s `git.deploymentEnabled` deploys `main` to production, and each branch named `preview/<name>` as a preview. No other branch deploys. [Verifying work](../delivery/verifying-work.md#getting-a-preview) says how to get a preview.

- **Keep `main` deploying when you change the patterns.** A branch deploys when any pattern that matches it is `true`.

## Storybook on previews

A preview serves the app's [Storybook](stories.md) beside the app, at `/storybook/index.html` on the preview's host.

- **Build Storybook only when `VERCEL_ENV` is `preview`, and delete any older copy before every build.** Production, local builds and CI then never serve one.
- **Give its address with `index.html`.** `/storybook/` redirects to `/storybook`, which isn't found.
- **Don't let `next.config.ts` or a `proxy.ts` rewrite, redirect or block `/storybook/` and what's under it, or set a header there that stops framing.** Storybook's page shows each story in an iframe from the same host. An app-wide Content Security Policy, or `X-Frame-Options: DENY`, would leave that iframe blank. A rewrite or redirect would break the paths to its own files, which are relative to its page.

## The environment's variables

These rules apply [Fail fast](error-handling.md#fail-fast) to settings. How the app reads and checks each variable is in [Types and schemas](types-and-schemas.md#the-environment).

- **Fail `next build` on any public variable that's set but malformed.**
- **Fail a Vercel production or preview build whose `NEXT_PUBLIC_CONVEX_URL` is missing or malformed,** or that lacks `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets itself while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Check `NEXT_PUBLIC_CONVEX_URL` again when the server reads it,** since local and CI builds skip that check. A route then answers with an error, and logs it. Both name the variable.

## Changing this document

The reasons for these rules and the decisions behind them are in [deployment.meta.md](deployment.meta.md). Read it only when changing or questioning a rule here.
