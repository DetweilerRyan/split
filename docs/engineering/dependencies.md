# Choosing and adding dependencies

A dependency is any npm package in `package.json`, and anything else the repository runs but doesn't own, such as a tool the sandbox kit installs. A well-chosen dependency beats hand-written code for a problem someone else has already solved, and each one also adds something to install, update, ship to the browser, and trust.

So adding one is a decision, and **the decision is the repository owner's alone**. An agent's job is to notice when a dependency would help, find and evaluate candidates, and recommend one.

## When to look for one

Look before writing the code when the problem is general rather than SplitSmart's (parsing a format, speaking a protocol, generating a QR code), or when hand-written code keeps needing edge-case fixes for behaviour that has nothing to do with splitting receipts.

Don't look when a few lines of the platform or standard library do the job, when a package already in `package.json` does it, or when the logic is specific to this app.

## Evaluating

Name two or three candidates, and always include the two baselines: writing it ourselves, and using something already installed. Answer each question for each candidate, from the npm page, the source repository, and [deps.dev](https://deps.dev/). Date the answers, since they change.

| Question                       | What to check                                                                                                                                                                                                                                                                                                                        |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Is it needed?**              | What it replaces, in code and tests we'd otherwise own, and how much of the package we'd use.                                                                                                                                                                                                                                        |
| **Is it the real one?**        | The name matches the one the project's own site links to. A similar, more popular name suggests typosquatting.                                                                                                                                                                                                                       |
| **Is it maintained?**          | A release and commits in the last 12 months, and more than one maintainer or wide enough use that it would be forked.                                                                                                                                                                                                                |
| **Is it safe?**                | No known unfixed vulnerability in the version you'd add (`npm audit` after a trial install), and how fast past ones were fixed.                                                                                                                                                                                                      |
| **Does the license allow it?** | A common open-source license, for the package and what it pulls in.                                                                                                                                                                                                                                                                  |
| **What comes with it?**        | Its own dependencies (`npm view <package> dependencies`), install scripts, and what it adds to the client bundle if it runs in the browser.                                                                                                                                                                                          |
| **Does it fit here?**          | It works with Next.js on Vercel, in the browser where the app uses it, and in the sandbox kit: any host it contacts at install or run time must be allowed in the kit's [network policy](../../.sbx-kits/splitsmart/splitsmart.yaml). It can be replaced by a fake in tests ([testing conventions](testing/testing-conventions.md)). |

**Then try it** in a sandbox or a throwaway branch, after the checks above, since installing a package runs its code. Don't commit the trial.

## Recommending and approval

- **Recommend one option,** and say in a line each why the others lost. "Add nothing" is a valid recommendation. When two are close, prefer the one already installed, then the one with fewer dependencies of its own.
- **Put the proposal in the issue or pull request:** the need, the candidates, the trial's result, and the recommendation.
- **Only the owner approves a new dependency,** in writing, in the issue, the pull request, or the session. Until then, no commit adds it to `package.json` or imports it. Approval covers one package in one role; it doesn't carry over to the next package.
- **A version update of an approved dependency needs no new approval,** including a security update. Read its changelog for breaking changes, and run the [definition-of-done checks](../../AGENTS.md#definition-of-done).
- **Updating `playwright` or `@playwright/test` also updates CI's container image.** Follow [CI](ci.md#updating-what-ci-runs).

## After approval

1. Add it with an exact version, `npm install --save-exact <package>@<version>` (with `--save-dev` for tooling), and commit the updated `package-lock.json` with it. Choose a release published at least two weeks before you add it, or update to it.
   - **Choose a younger release when it fixes a high or critical advisory** that every release at least two weeks old has, in the package or one it brings in. Take the oldest release that fixes it. `npm audit` names the advisory and its severity.
   - Wrong: keeping `convex` 1.51.1, whose `ws` has a high advisory, until 1.51.2, which fixes it, is two weeks old.
2. Allow any hosts it needs in the kit's network policy.
3. Where practical, keep it behind one module of ours, so replacing it later changes one file.

Removing a dependency undoes the same steps in one change.

## Checking for known advisories

`npm run audit` fails on a high or critical advisory that `npm audit` reports, unless [`allowed-advisories.json`](../../allowed-advisories.json) allows it. It says which ones reach what ships.

- **Check every dependency, dev ones included.** A dev dependency runs on the machine that develops the app, as Vite's dev server did in [#449](https://github.com/DetweilerRyan/split/issues/449).
  - Wrong: auditing with `--omit=dev` only, or under `NODE_ENV=production`, which leaves dev dependencies out.
- **Run it whenever a change touches `package.json` or `package-lock.json`,** with the [definition-of-done checks](../../AGENTS.md#definition-of-done), and say in the pull request that it passed. It isn't one of them, since a new advisory can fail it with no change to the repository.
  - Wrong: adding `npm run audit` to `AGENTS.md`'s definition of done, or to `ci.yml`'s `Definition of done` job.
- **The Audit workflow runs it daily,** and on each push to `main`, as [CI](ci.md#the-audit-workflow) says.
- **When it exits 1, update the package past the advisory,** as [After approval](#after-approval) says, its exception for a security fix included. The fix may be only the lockfile, when the release that fixes it is in its parent's range.
- **When it exits 2, no advisory was checked.** `npm audit` gave no report, twice, as in an outage. Run it again later.
- **It warns when npm's registry isn't `https://registry.npmjs.org/`.** A registry that doesn't serve npm's advisories answers as if there were none, and the check then passes.
- **Allow an advisory only when the owner agrees,** under "For the owner to confirm": when no release fixes it, or when it can't reach this repository, such as one in code the repository never runs. Never allow one to make the check pass.
  - Wrong: allowing `ws`'s high advisory to get a pull request through, when a release that fixes it is in its parents' ranges.
- **Allow it only in `allowed-advisories.json`, with an expiry,** so the decision is reviewed in the repository and comes back for a fresh one.
  - Wrong: dismissing the advisory in Dependabot, or writing an entry with no expiry.
- **An entry in `allowed-advisories.json`** is an object in its array, `[]` when nothing is allowed, with these fields, each a non-empty string. Dates are UTC days: an entry added late in the evening west of Greenwich may need the next day's date.

  | Field     | Holds                                                                             |
  | :-------- | :-------------------------------------------------------------------------------- |
  | `id`      | The advisory's GHSA id, as `npm audit`'s advisory URL ends: `GHSA-xxxx-xxxx-xxxx` |
  | `package` | The package the advisory is in, as `npm audit` names it                           |
  | `reason`  | Why it's allowed, and the issue tracking the fix when there is one                |
  | `added`   | The day it was added, `YYYY-MM-DD`, in UTC, no later than today                   |
  | `expires` | The UTC day the check starts failing on it again, 1 to 90 days after `added`      |

  ```json
  [
    {
      "id": "GHSA-xxxx-xxxx-xxxx",
      "package": "<package>",
      "reason": "No release of <package> fixes it yet, and it reaches only the dev server. Fix tracked in #<n>.",
      "added": "2026-12-16",
      "expires": "2027-03-16"
    }
  ]
  ```

- **An advisory without a GHSA id can't be allowed.** Every advisory `npm audit` reported came from GitHub's database, with one. If one ever has none, ask the owner.
- **The check also fails on a malformed entry, one added after today, an expired one, or one for an advisory `npm audit` no longer reports as high or critical.** Renew an expired entry only with a new reason, and the owner's agreement again. Remove one that no longer applies.

## Changing this document

The reasons for these rules, their sources, and the cases behind them are in [dependencies.meta.md](dependencies.meta.md). Read it only when changing or questioning a rule here.
