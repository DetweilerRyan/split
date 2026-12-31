# Ready gate: reasons

Why the ready gate, [`ready-gate.ts`](ready-gate.ts) and the modules beside it, works the way [its README](README.md) describes. Read this only when changing or questioning the gate.

## It's a gate

- **It refuses the command, where the Stop hook only advises.** A rule that asks a session to run a review is skipped under load, as [reviewing work's sidecar](../../docs/delivery/reviewing-work.meta.md#review-rounds) records.
  - **Option not taken: advice at a stop.** The Stop hook can't tell that a session is about to mark a pull request ready, and its advice doesn't stop one.
  - **Cost:** an agent can write the line without running the check. That is a false statement to the owner, not an oversight, and nothing here stops it.
  - **Reopen when:** a pull request is marked ready with a line no guide reviewer printed.
- **It checks one thing: the line for the code as it is now.**
  - **Option not taken: checking the description's headings,** to refuse a section no procedure defines. A description rightly has sections the procedure doesn't list, such as a dependency's record, so the gate would hold a second copy of the rules.
- **It refuses `gh pr ready` only.**
  - **Gap left open: `gh pr create` without `--draft`,** which opens a pull request ready, and GitHub's API or web page. [`AGENTS.md`](../../AGENTS.md#boundaries) bans the first in words.

## It reads the command's text itself

- **The settings entry has no `if` pattern, so the script runs before every Bash call.** Sessions type `gh pr ready` inside a longer line, after a push. Claude Code's [hooks reference](https://code.claude.com/docs/en/hooks), read on 2026-12-31, calls the `if` filter "best-effort", and matches it against each subcommand as Claude Code splits them. That would miss `timeout 60 gh pr ready`.
  - **Cost:** about 60 ms before each Bash call, measured on 2026-12-31 as Node starting a script. The script reads no JSON unless its input holds the word "ready".
  - **Reopen when:** Claude Code documents an `if` that matches a command behind a wrapper.
- **A reader of shell text written here, not a package.** No package the repository installs parses a shell command line, checked on 2026-12-31.
  - **Option not taken: a pattern matched on the whole line.** It takes `echo "gh pr ready"` and a here-document's text as the command. Sessions here write documents through here-documents.
  - **Gap left open: no shell-parsing package was evaluated.** A dependency needs the owner's approval.
  - **Reopen when:** the reader needs a second fix for something bash reads otherwise. [Choosing and adding dependencies](../../docs/engineering/dependencies.md) covers proposing a package then.
- **`gh pr ready` anywhere among a command's words counts,** not only at its start, so a wrapper needs no list of wrappers.
  - **Cost:** it also refuses `echo gh pr ready`, unquoted, when the branch's pull request has no guide check.

## It refuses when it can't tell

- **Any failure after it has seen a `gh pr ready` refuses the call.** A wrongly refused call costs one more try, and the refusal says why. A wrongly allowed one tells the owner that code was checked when it wasn't. When `gh` can't answer the gate, `gh pr ready` would most likely fail too.
  - **Option not taken: allowing the call when `gh` fails.** A network fault at the wrong moment would pass an unchecked pull request in silence.
- **The hook's input is read by hand, in [`input.ts`](input.ts), not with a zod schema.** Reading it must need no package, so that the gate can refuse a `gh pr ready` where `node_modules` is missing. With zod there, a missing package would crash the hook, which allows the call.
- **Input it can't read is allowed.** The script runs before every Bash call, so refusing there would stop the session's shell.
- **The settings entry leaves `onFailure` unset,** so a script that crashes or times out allows the call, as the hooks reference says. With `"onFailure": "block"`, one bug in the script would stop every Bash call.
  - **Cost:** a gate broken by a bad edit is off, and only its tests say so.
- **It follows `cd`, and refuses a folder or a pull request the shell would expand.** A coordinating session marks a branch ready from another folder, with `cd <worktree> && gh pr ready`. The gate reads the text and expands nothing, so `$number` could name any pull request.
- **A pull request of another repository can't pass,** since the checkout holds none of its commits. This gap is left open: sessions here mark only this repository's pull requests ready.

## The id

- **It is `git patch-id`, the tool git has for telling whether two patches are the same change.** The id ignores line numbers and spacing.
- **No lines of context, `-U0`.** With git's usual three, a rebase past a change to a neighbouring line changed the id, tried on 2026-12-31. The branch's own lines were the same.
  - **Cost:** the same lines added at another place in a file give the same id.
- **Markdown is left out,** so a commit that only changes documents asks for no new check. [The guide check](../../docs/delivery/reviewing-work.md#the-guide-check) is owed for a diff that changes code.
  - **Option not taken: the Stop hook's lists of app and tooling paths.** They leave out workflows and the end-to-end tests, which the engineering guides govern, and they're a list to keep.
  - **Cost:** a change to a guide, a skill or an agent's brief is never gated.
- **The base and head are the commits GitHub names,** not the checkout's `HEAD` or `origin/main`. So the gate reads what the owner would merge, wherever the command runs, and a stale `origin/main` can't widen the diff.
  - **Cost:** after `main` moves, the gate asks for a `git fetch` before it can answer. It names the commit to fetch by its id, never a branch, whose name could hold what a shell runs.
- **Git's other diff settings aren't fixed on the command line.** The reviewer's run and the gate's run read the same settings when they share a machine.
  - **Reopen when:** a line printed on one machine is refused on another.

## The line

- **The guide reviewer prints the line by running the script,** and the refusal doesn't print it. So the line in a description came from a run that read that diff, and no document spells its format.
  - **Option not taken: printing the current id in the refusal.** The quickest way past the gate would then be to paste it.
- **One script with a `--line` mode,** not a second one, since both sides must build the id the same way.
