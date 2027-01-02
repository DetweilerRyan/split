# Agent guidelines

How AI coding agents work on SplitSmart. Keep this file a map: rules that apply to every session live here, and everything else lives in the document a pointer below names.

## Product guidance

Before designing or redesigning a screen, mocking one up, sketching options, starting a design canvas, or iterating on a screen's design, follow [Designing a UI](docs/discovery/designing-ui.md).

For extracting receipt data and generating SplitSmart room links, follow the [receipt-generation skill](skills/receipt-generation/SKILL.md).

## Project stage

SplitSmart is in **alpha**: the owner is its only user, and nothing promises to stay stable between releases. Read these for the rules it relaxes:

- [the delivery procedures](docs/delivery/README.md), for reviews, decisions, batching and CI on a pull request;
- [Sync](docs/engineering/sync.md), before changing the room document's shape;
- [Deployment](docs/engineering/deployment.md), for which branches Vercel deploys.

The quality bars stay: the definition of done below, and every testing rule.

## Where to read more

| Document                                                                       | Read when                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :----------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs/discovery/`](docs/discovery/README.md)                                  | Before designing or redesigning a screen, mocking one up, sketching options, starting a design canvas, or iterating on a screen's design. Read the index, then each procedure whose "Read when" matches.                                                                                                                                                                                                                            |
| [`docs/delivery/`](docs/delivery/README.md)                                    | Before writing or editing an issue, or any branch, worktree, pull request, or post-merge task; or when a change makes a choice its issue didn't settle, or depends on something only a deploy has. Read the index, then each procedure whose "Read when" matches.                                                                                                                                                                   |
| [`docs/user-experience/`](docs/user-experience/README.md)                      | Before designing, changing or reviewing anything a person sees, hears or taps, or changing what the code behind it works out, such as an amount or who's in the room. Read the index, then each document whose "Read when" matches.                                                                                                                                                                                                 |
| [`docs/engineering/`](docs/engineering/README.md)                              | Before writing, changing or reviewing code or tests, or adding a dependency. Read the index, then each procedure whose "Read when" matches.                                                                                                                                                                                                                                                                                         |
| [`docs/prose/single-source-of-truth.md`](docs/prose/single-source-of-truth.md) | Before writing, moving, or reviewing documentation, skill files, comments in code or config, or issue and pull request text.                                                                                                                                                                                                                                                                                                        |
| [`docs/prose/indexes-and-triggers.md`](docs/prose/indexes-and-triggers.md)     | Before adding, moving or removing a guide, or a `README.md` that indexes guides; before adding or changing a "Read when", a pointer to a guide in this file, or the `description` of a `SKILL.md` or of a file under `.claude/agents/`; before adding or removing a rule in a guide that has a row, or changing where one applies or what the guide says it covers; or before writing a step at which another guide's rule applies. |
| [`docs/prose/clarity-and-brevity.md`](docs/prose/clarity-and-brevity.md)       | Before writing, rewriting or reviewing a document, a skill file or a sidecar, or when asked to review one for clarity or brevity.                                                                                                                                                                                                                                                                                                   |
| [`docs/prose/meta-sidecars.md`](docs/prose/meta-sidecars.md)                   | Before adding to, editing or reviewing a `.meta.md` sidecar, or changing a file that has one; or when a change rejects an option, or makes another decision someone could later undo.                                                                                                                                                                                                                                               |
| [`docs/sandbox/secrets.md`](docs/sandbox/secrets.md)                           | When a task needs a credential for a service, or an authenticated request is refused in a sandbox.                                                                                                                                                                                                                                                                                                                                  |
| [Stop hook README](scripts/stop-hook/README.md)                                | Before changing the Claude Code Stop hook or anything under `scripts/stop-hook/`, or proposing a change to what it runs. Its "Goal" says what belongs in a stop.                                                                                                                                                                                                                                                                    |
| [Sandbox kit README](.sbx-kits/splitsmart/README.md)                           | Before starting, changing, or troubleshooting the Docker Sandbox, or changing anything under `.sbx-kits/`.                                                                                                                                                                                                                                                                                                                          |
| [Dev container README](.devcontainer/README.md)                                | Before opening, changing, or troubleshooting the VS Code dev container, or changing anything under `.devcontainer/`, or which checks need Docker.                                                                                                                                                                                                                                                                                   |

A file's `.meta.md` sidecar holds the reasons behind it. Read a sidecar only when changing or questioning that file, never to follow it. Where a sidecar and its file disagree on what the file does, trust the file.

## Boundaries

- **Don't add a dependency without the owner's approval.** Follow [Choosing and adding dependencies](docs/engineering/dependencies.md) before proposing or adding one.
- **Don't merge `main` into a feature branch.** Rebase onto `origin/main` and update the branch with `git push --force-with-lease`. Never force-push `main`.
- **Don't open a pull request as ready, merge one, or push to `main`.** Open pull requests as drafts and follow [Submitting work](docs/delivery/submitting-work.md). The owner merges.
- **Don't act on the owner's feedback given in the session on an open pull request without recording it in the description's "Decisions made".** Any request in the session that changes an open pull request is feedback, including an approval or a choice between options you offered, even when it reads as a new task. Follow [Revising work](docs/delivery/revising-work.md).
- **Don't keep project knowledge in agent memory.** Claude Code auto memory is off for this repository (`autoMemoryEnabled: false` in [`.claude/settings.json`](.claude/settings.json)). Anything worth keeping (conventions, environment quirks, deferred work) belongs in the repository or in a GitHub issue.
- **Don't put a credential in the repository or the sandbox.** Follow [Sandbox secrets](docs/sandbox/secrets.md).

## Definition of done

A change is not done until each of these exits with code 0, run from the repository root. [A change to Markdown alone](#a-change-to-markdown-alone) needs only two of them. Run them yourself before pushing: a change is done when they pass locally. A pull request needs no CI run; [CI](docs/engineering/ci.md#when-it-runs) says when one runs.

| Check             | Command                        |
| :---------------- | :----------------------------- |
| Lint              | `npm run lint`                 |
| Formatting        | `npm run format:check`         |
| Types             | `npm run typecheck`            |
| Tests             | `npm test`                     |
| Stories           | `npm run test:stories:changed` |
| Motion tests      | `npm run test:motion:changed`  |
| Tooling tests     | `npm run test:tooling:changed` |
| CRAP score        | `npm run oxcrap:app`           |
| Production build  | `npm run build`                |
| Entry imports     | `npm run check:entry-imports`  |
| Storybook build   | `npm run build-storybook`      |
| End-to-end tests  | `npm run test:e2e`             |
| Service tests     | `npm run test:service:changed` |
| Workflow security | `npm run lint:workflows`       |

`npm run format` fixes formatting in place. Lint rules are in [`.oxlintrc.json`](.oxlintrc.json) and formatter settings in [`.oxfmtrc.json`](.oxfmtrc.json); a warning fails the lint check. Gherkin `.feature` files are linted by [`.gplintrc`](.gplintrc)'s rules and formatted by [`scripts/format-features.ts`](scripts/format-features.ts), through the same commands, and the lint check fails on a step definition no feature uses ([`scripts/check-unused-steps.ts`](scripts/check-unused-steps.ts)). It also fails on a module in `src/components/` or `src/hooks/` that fewer than two folders import ([`scripts/check-shared-folders.ts`](scripts/check-shared-folders.ts)), and on an import of a file in another folder's `internal/` ([`scripts/check-internal-folders.ts`](scripts/check-internal-folders.ts)). Links in Markdown files are checked by [`.rumdl.toml`](.rumdl.toml)'s rules, through `npm run lint`. Disable a rule only on the line it flags, with a comment saying why the rule doesn't fit there. The entry imports check fails when app code can load before the `Temporal` polyfill ([its README](scripts/check-entry-imports/README.md)).

In a Docker Sandbox, wait until `~/.cache/splitsmart-kit.log` says `SplitSmart setup complete` before running them; the [kit README](.sbx-kits/splitsmart/README.md) says what to do if setup failed. Say in the pull request which checks you ran and which you did not.

### A change to Markdown alone

- **Run only Lint and Formatting for a change to Markdown alone.** Wrong: running the tests and the builds for a pull request of two guides, to be safe.
- **A change is to Markdown alone when every file its branch changes is named `*.md`,** in any folder. Count the files not yet committed too. On that branch, these then print nothing:

  ```bash
  git fetch origin main
  git diff --name-only origin/main...HEAD -- ':!*.md'   # in the branch's commits
  git status --short -- ':!*.md'                        # not committed yet
  ```

- **Run every check when either prints a file.** Wrong: running only Lint and Formatting for a guide and a comment in the script it names.

## Changing this document

The reasons for these rules are in [AGENTS.meta.md](AGENTS.meta.md). Read it only when changing or questioning a rule here.
