# Failing fast

What SplitSmart does when a preview or production deploy can't work, such as when a setting is missing or malformed. Rules for other cases will go here as they're decided.

## A deploy that can't work

- **Stop a preview or production deploy that can't work at the earliest point that can tell,** which is usually its build. A deploy that builds but can't do its job shouldn't take traffic.
- **When only a request can tell, answer it with an error,** and log what's wrong. Follow [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour): an error says what went wrong and what to do about it.
- **Give a setting a default only when the app works fully without it,** such as Liveblocks' own servers when no base URL is set.
- **Keep local and CI builds running without secrets.** Skip only the checks that need a secret there, and keep every other check.

## The environment's variables

How `src/env.ts` reads and checks each variable is in [Types and schemas](types-and-schemas.md#the-environment). These rules say when a check fails the deploy.

- **Fail `next build` on any public variable that's set but malformed.** `next.config.ts` imports `env.ts`, which checks the public environment when it loads.
- **Fail a Vercel production or preview build whose server variables are missing or malformed.** `next.config.ts` calls `checkDeployedServerEnv()`, which checks them when `VERCEL_ENV` is `production` or `preview`.
- **Check the server variables again when the server reads them,** through `serverEnv()`, since local and CI builds skip that check. A route then answers with an error, and logs which variable is wrong.

## Changing this document

The reasons for these rules and the decisions behind them are in [failing-fast.meta.md](failing-fast.meta.md). Read it only when changing or questioning a rule here.
