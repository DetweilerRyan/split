# Deployment

How SplitSmart's environments differ, and what a build checks before it deploys. More will go here as it's decided.

## Environments

- **Local runs and CI** build and test with no secrets and no `VERCEL_ENV`. They use a Convex backend that runs on the machine, which [`test-environment/appWithConvex.ts`](../../test-environment/appWithConvex.ts) starts beside the app.
- **Previews and production** are Vercel deploys. Vercel sets `VERCEL_ENV` to `preview` or `production`, and gives the build that environment's variables. It sets `VERCEL_ENV` only while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Leave `NEXT_PUBLIC_TAP_GUARD` unset everywhere but the end-to-end tests' build,** which turns the tap guard off, as [End-to-end testing](testing/end-to-end-testing.md#how-the-conventions-apply) says. A Vercel build fails when it's `off`.
- **Keep local and CI builds running without secrets.** Skip only the checks that need a secret there, and keep every other check.

Which Convex deployment each Vercel environment uses is [below](#convex), and its keys are in [Sandbox secrets](../sandbox/secrets.md).

## Which branches deploy

[`vercel.json`](../../vercel.json)'s `git.deploymentEnabled` deploys `main` to production, and each branch named `preview/<name>` as a preview. No other branch deploys. [Verifying work](../delivery/verifying-work.md#getting-a-preview) says how to get a preview.

- **Keep `main` deploying when you change the patterns.** A branch deploys when any pattern that matches it is `true`.

## Storybook on previews

A preview serves the app's [Storybook](stories.md) beside the app, at `/storybook/index.html` on the preview's host.

- **Build Storybook only when `VERCEL_ENV` is `preview`, and delete any older copy before every build.** Production, local builds and CI then never serve one.
- **Give its address with `index.html`.** `/storybook/` redirects to `/storybook`, which isn't found.
- **Don't let `next.config.ts` or a `proxy.ts` rewrite, redirect or block `/storybook/` and what's under it, or set a header there that stops framing.** Storybook's page shows each story in an iframe from the same host. An app-wide Content Security Policy, or `X-Frame-Options: DENY`, would leave that iframe blank. A rewrite or redirect would break the paths to its own files, which are relative to its page.

## Convex

Rooms sync through [Convex](../../convex/README.md). Every Vercel build runs `npm run build:vercel`, which is Convex's `convex deploy`. It finds the deployment, builds the app against that deployment's address, then pushes `convex/` to it. Vercel puts the build live only after all of that succeeds.

- **Production deploys to the Convex project's production deployment,** and each preview to a deployment of its own, named after its branch. The deploy key says which.
- **Give Vercel's Production environment a production deploy key, and Preview a preview deploy key,** each as `CONVEX_DEPLOY_KEY`. A build without one fails.
- **Never set `NEXT_PUBLIC_CONVEX_URL` in Vercel.** The deploy step gives the build its own deployment's address.
- **Set up the keys for [room passes](../../convex/README.md#who-may-open-a-room) in both environments,** as below. A deployment without the public key refuses to deploy, and a build without the private key fails.
- **Nothing checks that the two keys are a pair.** With a mismatch every build passes and no room opens: the MCP tool then answers that the server isn't set up, and `/api/room-pass` still gives passes Convex refuses. After setting or replacing keys, open a room on the deploy.
- **Nothing refuses a preview deploy key in Production.** Production would then deploy to a preview deployment, which Convex deletes. Convex refuses only the opposite, a production key in a preview build.
- **The functions go live before the app that calls them,** so for a moment the app before it calls the new ones. Change a function so that the last app still works with it, or change it in two deploys.
- **A preview's Convex deployment is deleted after 5 days,** or 14 on a paid plan, as [Convex's documentation](https://docs.convex.dev/production/multiple-deployments) says. An older preview then opens no room until it's redeployed.
- **Every phone with a room showing calls Convex every 10 seconds,** to stay on the room's list: about 8,640 calls a day for each. Convex's free plan allows 1,000,000 function calls a month, which is about 115 days of one phone, as its [limits](https://docs.convex.dev/production/state/limits) said on 2026-12-24.
- **`CONVEX_DEPLOY_KEY` is also in the running app's environment,** since Vercel gives a function every variable of its environment. The app never reads it.

### Setting up the keys

Do this on your own machine, not in a sandbox. Make one pair for production and another for previews.

1. Run `node scripts/room-pass-keys.ts`, which prints two values.
2. In Convex, add `ROOM_PASS_PUBLIC_KEYS`:
   - for production, to the production deployment's environment variables;
   - for previews, in Project Settings, as a default variable for preview deployments. Apply it to existing previews too.
3. In Vercel, add `ROOM_PASS_PRIVATE_KEY` to the matching environment, marked sensitive.
4. Redeploy.

To replace a key, make a new pair and set both values. Phones holding an old pass get a new one by themselves.

## The environment's variables

These rules apply [Fail fast](error-handling.md#fail-fast) to settings. How the app reads and checks each variable is in [Types and schemas](types-and-schemas.md#the-environment).

- **Fail `next build` on any public variable that's set but malformed.**
- **Fail a Vercel production or preview build whose server variables are missing or malformed,** or that lacks `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets itself while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Check the server variables again when the server reads them,** since local and CI builds skip that check. A route then answers with an error, and logs which variable is wrong.

## Changing this document

The reasons for these rules and the decisions behind them are in [deployment.meta.md](deployment.meta.md). Read it only when changing or questioning a rule here.
