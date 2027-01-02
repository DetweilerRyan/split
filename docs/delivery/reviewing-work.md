# Reviewing work

A review checks work against what it says it is for. It happens in two places:

- **Your own work, before you open its pull request, and again before pushing a revision.** Every session reviews its own branch before [submitting it](submitting-work.md), and again after [revising it](revising-work.md). Fix what the review finds, or say in the description why you left it.
- **Someone else's pull request,** when a session or agent is asked to check one. The owner decides whether it merges; the review says what the owner should know first. Report findings as review comments on the lines they concern.

The checks are the same in both, but for [the guides that govern the diff](#the-guides-that-govern-the-diff), which a round's reviewer checks.

## Review rounds

A round is one review of a pull request that the session runs or asks for, by someone other than its author, such as a subagent. Your own reviews before submitting and revising aren't rounds, and neither is the owner's review. Nor is a coordinating session's check of an agent's branch: [Coordinating work](coordinating-work.md#reviewing) says who starts that branch's round.

- **The session that starts a round puts the pull request back to draft, not the reviewer,** as [Draft until done](submitting-work.md#draft-until-done) says.
- **Give every pull request a round, whatever it changes.**
  - Wrong: skipping the round for a change to code that looks too small to need one.
  - Wrong: marking a pull request of guides ready with no round, because it changes no code.
- **Run a second round when commits are made after the first, whatever they change.**
  - Wrong: marking a pull request ready after a revision changed its code, on the first round alone.
  - Wrong: skipping the second round because the fix only reworded a rule.
  - **Run it before anyone marks the pull request ready.**
  - **Have it read the commits made after the first round, and only those.**
- **Run no third round.**
- **When you fix a second round's finding, check the fix yourself.** No reviewer reads it.
- **With no coordinator, start your own branch's rounds as [Coordinating work](coordinating-work.md#reviewing) has a coordinator start one.**

## Answering a reviewer's findings

Give each finding of a round one of four answers:

- **Fix it,** when it's right and worth the change.
- **Contest it with evidence,** when it's wrong. Cite what shows that: a file and line, or a recorded decision.
- **Escalate it to the owner,** when the repository can't settle it. List it under "For the owner to confirm", as [What the description carries](submitting-work.md#what-the-description-carries) says.
- **Decline it as a nit,** when it's right and not worth the change.

**Say in the description why you left each finding you contested or declined.** Right: "Contested: `rateFor` already refuses a negative weight, at `rates.ts` line 12."

## What to read

For your own work, read the whole diff of the branch against `main`, not only your last change:

```bash
git fetch origin main
git diff origin/main...HEAD
```

For a pull request, read in the order [the reviewer's rules](coordinating-work.md#when-you-are-the-reviewer) give.

## The guides that govern the diff

In a round, check the diff against each guide that governs it. Choose the guides from the diff:

1. **Read the "Where to read more" table in [`AGENTS.md`](../../AGENTS.md), and each index it points to.**
   - **Read the [testing index](../engineering/testing/README.md) too when the engineering index's Testing row matches the diff.**
2. **Answer yes or no for every row of each table,** with the path or the added line that decided it. Read a row as a question about the diff: does this change contain what the row names?
3. **Answer no for a row the diff can't decide,** such as one about a choice being made or a check failing. The next step decides it.
4. **For each guide answered no, read its headings only,** with `grep -n '^#'`. Choose the guide if a heading names something the diff does.
5. **Choose each guide an index's opening lines name for a change like the diff.** [Code design principles](../engineering/code-design-principles.md) is one, for every diff that changes code.
6. **Read every chosen guide in full.**
7. **For each file the diff changes, read its `.meta.md` sidecar if it has one.** [Meta sidecars](../prose/meta-sidecars.md#naming-and-linking) says how one is named. Wrong: checking a change to a config file with that file's sidecar unread.

Take no list of guides from memory, or from whoever started the round. Wrong: checking the diff against the guides its pull request's description names.

Then check the diff, and report:

- **Check each added or changed line against every rule of each chosen guide.**
- **Read the code around a change where the diff alone can't show a breach.**
- **Count a breach only in what the diff adds or changes.**
- **Say when a change undoes a decision its file's sidecar records, or leaves that sidecar out of date.** Wrong: passing a change that removes a retry, when the file's sidecar says why the retry is there.
- **List every row with its answer and what decided it,** one line each. Mark each guide chosen by its headings.
- **Report each breach as a finding, with three things:**
  - the file and line;
  - the guide's sentence, quoted, with the guide's path and heading;
  - what the diff does there, in one sentence.

## What a round reports

A round's reviewer adds these to its report. The coordinator [records each round](coordinating-work.md#reviewing) from them.

- **Give each finding a severity.** Wrong: six findings in one list, with nothing to tell a fault from a nit.
  - **High,** when the change does something wrong, or would break something.
  - **Middle,** when a rule or a behaviour works wrongly in a real case, or the change leaves a real gap.
  - **Low,** for a nit.
- **Say where each finding came from:** [the guides check](#the-guides-that-govern-the-diff), or reading the work against its issue and description.
- **Say how many words the guides you read in full hold.** Count them with `wc -w`.

## What the issue prescribed

Check each change the issue itself prescribed against the [code design principles](../engineering/code-design-principles.md), as you would any other change. A prescribed change that breaks one is a finding, though the issue asked for it. Wrong: passing a merge of two functions that only read alike, because the issue listed it.

Leaving such a change out is no gap when it's listed under "For the owner to confirm", as [Deciding or asking the owner](submitting-work.md#deciding-or-asking-the-owner) says.

## Rules that record an owner's decision

For each rule the work adds or changes to record an owner's decision:

- **Check it carries a "wrong" example** of what the owner rejected, as [Revising work](revising-work.md#steps) says.
- **Check the rule's wording rules that example out.** Read the rule as someone who wants the rejected option would.

A missing example, or wording that lets it through, is a finding. Wrong: passing a rule with no example, because its wording reads clearly.

## Changed test expectations

Check every changed test expectation against what the work is for. Each one needs a reason that the work's intent explains, written in the description under "Changed test expectations" (see [What the description carries](submitting-work.md#what-the-description-carries)). In your own review, write the reason down now, for the description.

A changed expectation with no reason, or with a reason the intent doesn't cover, is a finding: report it, and don't approve until it's explained or reverted.

## New and moved modules

For each module the work adds, and each module it moves code into:

- **Check whether the code needs a property test,** as [Property testing](../engineering/testing/property-testing.md#when-to-write-one) says: a rule you can check without working out the answer the way the code does. If it does, it needs one. A missing one is a finding.
- **Check the tests that covered the code before still reach it.** A test of the file it came from may have covered only one case of what moved.

When a finding says the tests can't catch a bug, answer it with a test that can, such as a property test, not only with examples of the case the finding names.

## Mutants only a property kills

A mutant that [property testing's rule on property-only mutants](../engineering/testing/property-testing.md#writing-one) asks about, with no [example test](../engineering/testing/testing-conventions.md#which-project-a-test-belongs-in) added, is a finding. That rule says what to add and how to check.

## Changing this document

The reasons for these rules, their sources, and the cases behind them are in [reviewing-work.meta.md](reviewing-work.meta.md). Read it only when changing or questioning a rule here.
