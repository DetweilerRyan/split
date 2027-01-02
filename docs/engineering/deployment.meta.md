# Deployment: reasons and sources

Why [deployment.md](deployment.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner proposed on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498158674), 2026-12-07, with [error-handling.md](error-handling.md) holding the principle it applies. The reasons for that split are in [error-handling.meta.md](error-handling.meta.md#the-document).

## Environments

- **Why local and CI builds have no secrets:** the [sandbox secrets](../sandbox/secrets.md) rules keep the Liveblocks secret key out of sandboxes, and on 2026-12-08 CI built without it. Both must still build and test.

- **`NEXT_PUBLIC_TAP_GUARD` is set only by the end-to-end tests' build,** which turns the tap guard off, from the owner's decision on [#441](https://github.com/DetweilerRyan/split/issues/441) on 2026-12-16 ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). It's a build-time setting, so the tests' build differs from a deploy in that one way. `checkDeployedEnv` refuses it `off` on a Vercel build, from #451's review on 2026-12-16. **(house choice)**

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

## The data service

- **The build runs inside `convex deploy`,** which is how [Convex's guide to Vercel](https://docs.convex.dev/production/hosting/vercel) sets a project up, read on 2026-12-24. It's what gives the build its deployment's address, so a preview reaches a deployment of its own with nothing set by hand.
  - **Cost:** a build with no `CONVEX_DEPLOY_KEY` fails, so the key has to be in Vercel before the first build that has this.
- **Vercel's Marketplace holds the deploy keys, and nobody gives Vercel one by hand.** The Convex project was made from Vercel, and `CONVEX_DEPLOY_KEY` was found already in Vercel on 2027-01-02. [Convex's guide to Vercel](https://docs.convex.dev/production/hosting/vercel), read that day, says: "Convex projects created through the Vercel Marketplace will automatically be configured to deploy automatically." It doesn't say which variables that sets, or for which environments.
  - **Checked for Preview on 2027-01-02:** a preview build deployed with the stored key, and a deployment named for its branch appeared in the Convex project. Vercel doesn't show the keys' values.
  - **Not checked:** Production's key. The first build of `main` that runs `convex deploy` is its test.
  - **Option not taken: replacing both with keys made by hand.** This is a preference for leaving alone what the Marketplace manages.
  - **A key made by hand needs one permission.** [Convex's page on deploy keys](https://docs.convex.dev/cli/deploy-key-types) said on 2027-01-02: "For a CI/CD pipeline that runs `npx convex deploy`, enable the `deployment:deploy` permission." Its guide to Vercel puts a production key in Vercel's Production environment alone, and a preview key in Preview.
  - **Reopen when:** a Vercel build fails at `convex deploy` for want of a key, or for one it refuses.
- **The deploy reads the stored key, with `CONVEX_DEPLOY_CONFIG` unset.** With it set, Convex's CLI asks Vercel for a token for the Marketplace's resource. It exchanges that with Convex for a short-lived key, which replaces `CONVEX_DEPLOY_KEY` (`src/cli/lib/deploymentSelection.ts` and `vercelOidc.ts` in 1.52.0, read on 2027-01-02). Vercel refused the token.
  - **The case,** on 2027-01-02: two preview builds stopped at `Minting a Vercel token for "convex" failed with HTTP 404 (not_found): Not found`. A build of the same files with the variable unset passed.
  - **Why Vercel refused isn't known.** [Its page on these tokens](https://vercel.com/docs/integrations/create-integration/oidc-resource-tokens), read that day, gives three causes for that answer. One is a resource not connected to the deployment's environment, and this one was connected to Preview and Production. The others are a caller without access, and an integration not enabled for minting them. [The customer's page](https://vercel.com/docs/integrations/install-an-integration/resource-tokens), updated 2026-12-23, calls the tokens a private beta.
  - **Option not taken: leave the variable set, and wait for the token to work.** No build could deploy until Vercel or Convex acted.
  - **Cost:** the build steps round what the Marketplace set up. The CLI's source says a resource without a stored key sets `CONVEX_DEPLOY_KEY` to a placeholder. If this project's becomes one, a deploy fails until the unset comes out.
  - **Reopen when:** a `preview/` build with the unset removed passes, or a deploy fails on a key Convex refuses.
- **Checked on 2026-12-24 against a Convex cloud deployment,** with a deploy key: the build command deployed the functions and the presence component, the app built against the address it was given, and 147 end-to-end scenarios passed against it.
  - **Not checked:** a production deployment. A preview built on Vercel on 2027-01-02, and nobody opened its pages.

## Storybook on previews

- **Asked for by the owner** in a Claude Code session on 2026-12-13: "can we have a preview also run storybook so i can test 367". A preview already deploys the branch under review, so the owner can open its stories without running Storybook locally. Production gets nothing from it.
- **Why a preview's own deploy, not a second Vercel project:** one project keeps one build count against Hobby's 100 a day, as [Which branches deploy](#which-branches-deploy) says, and needs no settings outside the repository.
- **Why `package.json`, not a script in `scripts/`:** the command only chains programs that have their own checks, with no logic of its own to test. A preview's build runs it.
- **Why it builds into `storybook-static/` and moves it,** checked locally on 2026-12-13 with Storybook 11.0.3 and Next.js 16.4.5: `@storybook/nextjs-vite` copies `public/` into its build, so `storybook build -o public/storybook` failed with "cannot copy ./public to a subdirectory of self".
- **Why `index.html`,** checked the same day with `next start`: `/storybook/` answered 308 to `/storybook`, which answered 404, since Next.js serves `public/` files only by their full path. `/storybook/index.html` loaded and rendered a story in Chromium, with no failed request, since Storybook's build links its files relatively. `next.config.ts` then set headers only on `/r/:path*` and `/ingest`, and the repository had no `proxy.ts`.
- **How a build did it,** on 2026-12-13: `vercel.json`'s `buildCommand` ran `npm run build:vercel`. That deleted `public/storybook/`, and on a preview ran `npm run build-storybook` and moved `storybook-static/` there, before `next build`. `.gitignore` listed `/public/storybook/`.
- **No test of `build:vercel`:** it hands the build to `convex deploy`, and `build:vercel:app`'s only decision is one string comparison of `VERCEL_ENV`. A check after its first production deploy, that `/storybook/index.html` answers 404 there, guards it instead.
- **What would reopen it:** a preview build that outgrows Vercel's build time or output limits, or a production need for Storybook.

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
