# Failing fast: reasons and sources

Why [failing-fast.md](failing-fast.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner asked on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497948577), 2026-12-07. The rule for Vercel builds had gone into `types-and-schemas.md`, which "is about how to use typescript types and zod schemas". The owner: "it is not meant to contain docs regarding how this project uses a fail fast philosophy in production and how that philosophy is applied to missing or malformed env vars in preview or production."

## A deploy that can't work

- **The owner's preference,** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908): "i prefer a fail early and crash apporach. there's no reason for the app to succesffuly deploy if it can't function. prefer failing the build or crashing early when running in preview or production environments".
- **An earlier case of it:** the owner chose "Fail the build" for a malformed variable on [#183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7331304415). Not chosen then: falling back to the defaults with a console warning. Its other reasons are in [types-and-schemas.meta.md](types-and-schemas.meta.md#the-environment).
- **Why the build, not the first request:** Vercel builds with the same variables the functions run with, and a changed variable needs a redeploy. A failed build stops the deploy before it takes traffic.
- **Why local and CI builds skip the secret's check:** neither has the secret key, and both must still build. The [sandbox secrets](../sandbox/secrets.md) rules keep it out of sandboxes.

## The environment's variables

- **Why `VERCEL_ENV`:** Vercel sets it to `production` or `preview` on its own builds, so no variable of our own is needed. A `SPLIT_ENV` naming the deployment was recommended against on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050), and the owner accepted that. CI and local builds have no `VERCEL_ENV`.
- **Checked on Vercel:** #243's preview built with the check and its sensitive secret key. That showed Vercel gives the build sensitive variables.
- **What would reopen it:** a host other than Vercel, which wouldn't set `VERCEL_ENV`. Or a setting that can change without a redeploy, which a build can't check.
