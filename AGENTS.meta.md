# Agent guidelines: reasons

Why the rules in [`AGENTS.md`](AGENTS.md) are as they are. Read this only when changing or questioning one of them. Following `AGENTS.md` needs nothing from this file.

## A change to Markdown alone

- **A change to Markdown alone runs Lint and Formatting, and no other check.** No other check can fail on what such a change holds, but for the two cases under "Cost". On 2027-01-02 all fourteen ran three times on a pull request of nine Markdown files ([#575](https://github.com/DetweilerRyan/split/issues/575)).
  - **What the two read,** on 2027-01-02: `npm run lint` ended with rumdl's check of every Markdown file's links and anchors, and `npm run format:check` had oxfmt check their formatting.
  - **What it saves:** on 2027-01-02, in the sandbox, with nothing else running, the fourteen checks took 131 s on a branch that changed only Markdown. Lint and Formatting took 7 s of that. The end-to-end tests took 61 s, and `npm test` 34 s.
  - **Option not taken: `npm run test:tooling:changed` as a third check.** It runs every tooling test for a change to any file under `scripts/`, a document included.
    - **What it would run, and for what:** on 2027-01-02, 30 of the 193 Markdown files were under `scripts/`, and `npm run test:tooling` took 69 s. One tooling test read one of them: it checked that oxCrap's README showed the config's defaults.
    - **What already runs that test:** the stop hook, at each stop that changes the README, since the test sits beside it and is named for it. Each push to `main` runs every tooling test.
  - **Option not taken: a script that chooses the checks from what changed,** as `npm run test:tooling:changed` chooses the tooling tests. It leaves a session nothing to judge. It is code, with tests and a document of its own to keep, and `AGENTS.md` would still name it. The rule's words cost every session about 130 words of `AGENTS.md`, and cost a session with a change to check one command.
  - **Option not taken: rumdl and oxfmt by name, on the Markdown files.** On 2027-01-02 the two took under 1 s together, where Lint and Formatting took 7 s. It gives the repository a second pair of commands to keep in step with the first.
  - **Cost:** a change to Markdown alone can break a check that doesn't run for it. On 2027-01-02 there were two ways:
    - **a document that a test reads,** which was oxCrap's README alone;
    - **moving or deleting a document that a file of another kind names.** `.oxcraprc.json` named its help document, and `npm run oxcrap:app` fails without it. `next.config.ts` and the MCP route named the receipt skill, and no check read it.
    - **The next push to `main` runs every check,** as [CI](docs/engineering/ci.md#when-it-runs) says, so a check that fails shows after the merge.
  - **Reopen when:** a break reaches `main` from a change to Markdown alone.
- **Markdown alone means every changed file is named `*.md`, in any folder.** A file's name draws the line, and one command shows it. A list of document folders would need keeping.
  - **Option not taken: counting as code a Markdown file that a session loads as instructions, or that the app serves.** Those are a skill's `SKILL.md`, a role file under `.claude/agents/`, and the receipt skill the MCP server serves. Each changes what an agent or the app does.
    - **Why it lost:** on 2027-01-02 no check read what one of them says, so every check would run for it and none could fail. A review is what reads it, and [every pull request gets a round](docs/delivery/reviewing-work.md#review-rounds).
  - **Reopen when:** a check starts reading one of those files.
- **The command reads the branch's commits, not its working tree.** [Submitting work](docs/delivery/submitting-work.md#draft-until-done) asks for the checks on the commit pushed.
  - **Cost:** it prints nothing on `main`, whatever merged. So [cleaning up merged work](docs/delivery/cleaning-up-merged-work.md#steps) names the pull request's files for its own run of the checks.
