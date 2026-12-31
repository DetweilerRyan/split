# Ready gate

[`ready-gate.ts`](ready-gate.ts) is a Claude Code `PreToolUse` hook, set in [`.claude/settings.json`](../../.claude/settings.json). It runs before each Bash call of a session in this repository, and of each agent the session starts. It refuses a `gh pr ready` unless the pull request's description records a [guide check](../../docs/delivery/reviewing-work.md#the-guide-check) of the code the pull request changes now. The same script prints the line that records one.

## Goal

Marking a pull request ready tells the owner it may merge. The gate makes sure a guide reviewer has read the code that message is about.

- **A gate, not advice:** it stops the command, which the [Stop hook](../stop-hook/README.md#goal) never does.
- **One condition only:** the description holds the line for the code as it is now. It reads nothing else of the description.
- **Against forgetting, not against evasion:** it stops the command as it's usually typed. A session that hides the command from it is stopped by nothing.

## What it does

1. **Lets every other command run.** It reads the command line's text, and looks for `gh pr ready` as a command.
   - **It finds the call inside a longer line:** after `cd … &&`, `;` or a pipe, behind a wrapper such as `timeout 60`, and in `$(…)`.
   - **It leaves out `gh pr ready --undo`,** which makes a draft.
   - **It leaves out the words in a quoted string, a comment or a here-document.**
   - **It doesn't look inside a string that a shell runs,** such as `bash -c '…'` or `eval`, and it expands no variable.
2. **Reads the pull request with `gh pr view`,** in the folder the call runs in. It follows each `cd` earlier in the line, so a call that names no pull request reads the right branch's. A `cd` inside a subshell moves only the calls inside it.
3. **Works out the id of the code the pull request changes,** from its base and head commits as GitHub has them. [The id](#the-id) says what it covers.
4. **Lets the call run when the description holds the line for that id,** or when the pull request changes no file but Markdown.
5. **Refuses otherwise,** with exit code 2 and the reason on standard error, which Claude Code gives to Claude.
6. **Refuses when it can't tell.** That covers each of these:
   - `gh` fails, finds no pull request, or isn't there;
   - the checkout lacks one of the pull request's commits;
   - the call names its pull request, or a `cd` names its folder, with something the shell expands, such as `$number`;
   - the gate's own packages aren't installed.
7. **Lets a call run when it can't read its own input,** since it can then see no `gh pr ready`.

Claude Code lets a call run when a hook crashes or passes its time limit. The gate gives `git` and `gh` a time limit well inside its own, so it answers first.

## The id

The id is `git patch-id --stable` of the diff from the merge base to the head, with no lines of context, and with every `*.md` file left out.

| After this                                                       | The id                       |
| :--------------------------------------------------------------- | :--------------------------- |
| A rebase, however far `main` moved, with no conflict in the code | stays the same               |
| A commit message changed, or commits squashed or split           | stays the same               |
| A commit that changes only Markdown                              | stays the same               |
| Code spaced another way, as a formatter does                     | stays the same               |
| Any other change to a file that isn't Markdown, a fix included   | changes                      |
| A change to the pull request's description                       | stays the same: it's no file |

So a check of an earlier diff stops counting as soon as the code changes, and the gate asks for another.

## What Claude sees

```text
PreToolUse:Bash hook error: [node "$CLAUDE_PROJECT_DIR/scripts/ready-gate/ready-gate.ts"]: The ready gate refused `gh pr ready`. The description of pull request "https://github.com/acme/parcels/pull/12" records no guide check of its code as it is now. Its "Guide check:" line names another diff: the code changed after that check. Have the guide reviewer check the branch, then put the last line of its report in the description. docs/delivery/reviewing-work.md#the-guide-check says how.
```

## Running it by hand

Print the line for the branch you're on, against `origin/main`, or for another base and head:

```sh
node scripts/ready-gate/ready-gate.ts --line
node scripts/ready-gate/ready-gate.ts --line <base> <head>
```

Pass it the JSON a `PreToolUse` hook receives to see what it would do. It exits 2 to refuse and 0 to allow:

```sh
echo "{\"cwd\": \"$PWD\", \"tool_input\": {\"command\": \"gh pr ready 12\"}}" | node scripts/ready-gate/ready-gate.ts
```

## Changing it

| Module                             | Holds                                                                          | Tested by                                                                                                                                                                                                  |
| :--------------------------------- | :----------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ready-gate.ts`](ready-gate.ts)   | Reading the input, running the real `git` and `gh`, printing and the exit code | [`ready-gate.real.test.ts`](ready-gate.real.test.ts), which runs the script on throwaway repositories with a fake `gh`                                                                                     |
| [`input.ts`](input.ts)             | The hook's JSON input                                                          | [`input.test.ts`](input.test.ts)                                                                                                                                                                           |
| [`ready-calls.ts`](ready-calls.ts) | A command line's commands, and which of them mark a pull request ready         | [`ready-calls.test.ts`](ready-calls.test.ts), [`ready-calls.property.test.ts`](ready-calls.property.test.ts), and against bash in [`ready-calls.real.property.test.ts`](ready-calls.real.property.test.ts) |
| [`gate.ts`](gate.ts)               | Whether a call may run, and each refusal's words                               | [`gate.test.ts`](gate.test.ts), with a fake `git` and `gh`                                                                                                                                                 |
| [`guide-check.ts`](guide-check.ts) | The id, and the line that carries it                                           | [`guide-check.test.ts`](guide-check.test.ts), and [`guide-check.real.test.ts`](guide-check.real.test.ts) on throwaway repositories                                                                         |

- **The line's words:** `guideCheckLine` in [`guide-check.ts`](guide-check.ts). The gate and the `--line` mode both call it, so neither a document nor the reviewer's brief spells the line out.
- **Turning it off:** remove its entry from `.claude/settings.json`.

## Changing this document

The reasons for the gate's design, and the options not taken, are in [`README.meta.md`](README.meta.md). Read it only when changing or questioning the gate.
