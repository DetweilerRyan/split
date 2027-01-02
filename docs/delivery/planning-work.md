# Planning work

An issue records work to do. It says what's wrong and what done looks like, and leaves the design to the work that takes it up. That work follows the [code design principles](../engineering/code-design-principles.md). [Deciding or asking the owner](submitting-work.md#deciding-or-asking-the-owner) says what it does when an issue's instruction conflicts with one.

## Writing an issue

- **State the problem:** what's wrong, where it shows, and the evidence.
- **State the goal:** what done looks like, as an outcome a reader can check.
- **Leave the design to the work.** Name no module to merge, option to add or code to move.
- **Name a design only when the owner has decided it.** Quote the decision, and say where and when it was made, with a link where one exists. Wrong: an issue that names a design a session suggested.
- **Count a design written as an outcome, anywhere in the issue, as naming the design.** Wrong: "Done when: the two helpers are one function".
- **Write "Done when" as outcomes,** not as a tool's count. Wrong: "none of the clones remain", which leaves no room to keep one.

## Work too large for one pull request

- **Plan work too large to review as one pull request as a series of them.** For a branch that grows that large while it's built, [Starting work](starting-work.md#what-a-branch-covers) says what to do.
- **Have each pull request of the series leave `main` working.**
- **Track the series in one issue,** which lists its pull requests in order and says what each one leaves working.
- Wrong: one pull request of 12,000 lines that replaces a service and everything that uses it.

## An issue built from a tool's findings

When a tool's report is the evidence, such as a linter's or a profiler's:

- **Say to judge each finding** against the code design principles.
- **Say that keeping a finding, with a reason, is an acceptable result.**

Wrong: an issue that lists a linter's findings as the changes to make.

## Changing this document

The reasons for these rules and the case behind them are in [planning-work.meta.md](planning-work.meta.md). Read it only when changing or questioning a rule here.
