# Planning work

An issue records work to do. It says what's wrong and what done looks like, and leaves the design to the work that takes it up. That work then follows the [code design principles](../engineering/code-design-principles.md), which outrank the issue's instructions, as [Deciding or asking the owner](submitting-work.md#deciding-or-asking-the-owner) says.

## Writing an issue

- **State the problem:** what's wrong, where it shows, and the evidence.
- **State the goal:** what done looks like, as an outcome a reader can check.
- **Leave the design to the work.** Name no module to merge, option to add or code to move.
- **Record a design decision the owner made as the owner's,** with where and when it was given.
- **Write "Done when" as outcomes,** not as a tool's count. Wrong: "none of the clones remain", which leaves no room to keep one.

## An issue built from a tool's findings

When a tool's report is the evidence, such as a linter's or a profiler's:

- **Say to judge each finding** against the code design principles.
- **Say that keeping a finding, with a reason, is an acceptable result.**

## Changing this document

The reasons for these rules and the case behind them are in [planning-work.meta.md](planning-work.meta.md). Read it only when changing or questioning a rule here.
