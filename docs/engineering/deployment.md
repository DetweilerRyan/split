# Deployment

How SplitSmart's environments differ, and what a build checks before it deploys. More will go here as it's decided.

## Environments

- **Local runs and CI** build and test with no secrets and no `VERCEL_ENV`. They use Liveblocks' dev server.
- **Previews and production** are Vercel deploys. Vercel sets `VERCEL_ENV` to `preview` or `production`, and gives the build that environment's variables. It sets `VERCEL_ENV` only while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Leave `NEXT_PUBLIC_TAP_GUARD` unset everywhere but the end-to-end tests' build,** which turns the tap guard off, as [End-to-end testing](testing/end-to-end-testing.md#how-the-conventions-apply) says. A Vercel build fails when it's `off`.
- **Keep local and CI builds running without secrets.** Skip only the checks that need a secret there, and keep every other check.

Which Liveblocks project each Vercel environment uses is in [Sandbox secrets](../sandbox/secrets.md).

## Which branches deploy

[`vercel.json`](../../vercel.json)'s `git.deploymentEnabled` deploys `main` to production, and each branch named `preview/<name>` as a preview. No other branch deploys. [Verifying work](../delivery/verifying-work.md#getting-a-preview) says how to get a preview.

- **Keep `main` deploying when you change the patterns.** A branch deploys when any pattern that matches it is `true`.

## Storybook on previews

A preview serves the app's [Storybook](stories.md) beside the app, at `/storybook/index.html` on the preview's host.

- **Build Storybook only when `VERCEL_ENV` is `preview`, and delete any older copy before every build.** Production, local builds and CI then never serve one.
- **Give its address with `index.html`.** `/storybook/` redirects to `/storybook`, which isn't found.
- **Don't let `next.config.ts` or a `proxy.ts` rewrite, redirect or block `/storybook/` and what's under it, or set a header there that stops framing.** Storybook's page shows each story in an iframe from the same host. An app-wide Content Security Policy, or `X-Frame-Options: DENY`, would leave that iframe blank. A rewrite or redirect would break the paths to its own files, which are relative to its page.

## Convex on previews

A preview also deploys [`convex/`](../../convex/README.md), to a Convex deployment named after its branch, through `npm run deploy:convex-preview`. No screen uses it yet.

- **Give Vercel's Preview environment a Convex preview deploy key,** as `CONVEX_DEPLOY_KEY`. A preview without one skips the step.
- **Set up the keys for [room passes](../../convex/README.md#who-may-open-a-room) too,** or the preview skips the step. A deployment without the public key refuses to deploy.
- **Don't deploy `convex/` to production** until a screen uses it. Production then needs its own keys, made the same way.

### Setting up the keys

Do this on your own machine, not in a sandbox. Make a pair for previews, and later another for production.

1. Run `node scripts/room-pass-keys.ts`, which prints two values.
2. In Convex, open Project Settings and add `ROOM_PASS_PUBLIC_KEYS` as a default variable for preview deployments. Apply it to existing previews too.
3. In Vercel, add `ROOM_PASS_PRIVATE_KEY` to the Preview environment, marked sensitive.
4. Redeploy the preview.

To replace a key, make a new pair and set both values. Phones holding an old pass get a new one by themselves.

## The environment's variables

These rules apply [Fail fast](error-handling.md#fail-fast) to settings. How the app reads and checks each variable is in [Types and schemas](types-and-schemas.md#the-environment).

- **Fail `next build` on any public variable that's set but malformed.**
- **Fail a Vercel production or preview build whose server variables are missing or malformed,** or that lacks `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets itself while the project keeps its system variables on, as [README's deploy section](../../README.md#deploying) says.
- **Check the server variables again when the server reads them,** since local and CI builds skip that check. A route then answers with an error, and logs which variable is wrong.

## Changing this document

The reasons for these rules and the decisions behind them are in [deployment.meta.md](deployment.meta.md). Read it only when changing or questioning a rule here.
