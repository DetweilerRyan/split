# Planning work: reasons

Why [planning work](planning-work.md) says what it does. Read this only when changing or questioning a rule there. Following the procedure needs nothing from this file.

- **The owner's decision on [#368](https://github.com/DetweilerRyan/split/issues/368),** after a retrospective on 2026-12-11.
- **The case:** [#358](https://github.com/DetweilerRyan/split/issues/358) prescribed code changes, and its "Done when" was a tool's count: "none of the clones remain". Nothing allowed keeping a duplicate.
  - **What followed:** by 2026-12-11, [#363](https://github.com/DetweilerRyan/split/pull/363) had removed every clone a jscpd trial found. The owner had three of its merges undone, as [the principles' sidecar](../engineering/code-design-principles.meta.md#earned-complexitys-duplication-test) records.
  - **The root causes:** the issue prescribed the design, and its goal was a count that only merging could meet. The tool's findings measured similar text, and nobody sorted them by shared knowledge.
- **Problems and goals, not code changes:** the work that takes an issue up sees the code and the principles. The issue's author may not have. A goal leaves the work free to keep what the principles keep.
- **A tool's findings are evidence, not a to-do list.** Saying to judge each one, and that keeping one is acceptable, stops a list of findings from reading as a list of changes.
- **A document of its own:** writing an issue comes before any branch, so no other procedure's "Read when" fits it. Named `planning-work.md` for the stage, after the `<verb>-work.md` names in the [delivery index](README.md).
- **An issue may name a design the owner decided,** the [owner's decision](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632402074) on [#371](https://github.com/DetweilerRyan/split/pull/371), given in a Claude Code session on 2026-12-11. The post-rebase review that day found that "leave the design to the work" would forbid recording one. Every other design stays left to the work. The quote, with where and when, keeps the owner's decision apart from anyone else's. "Where and when, with a link where one exists" matches [revising work](revising-work.md), since a session decision may have no link. The "wrong" example names a session's suggestion, not the issue's author, because every issue is posted from the owner's account.
- **A design dressed up as an outcome counts as naming it, anywhere in the issue,** after two reviews on 2026-12-11. One is the review the [owner's comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632737468) answers. The other, of ae7be58, has no PR comment. "Done when: the two helpers are one function" prescribes the merge as surely as an instruction would.
- **The "wrong" example is [#358](https://github.com/DetweilerRyan/split/issues/358)'s "Done when".**

## Work too large for one pull request

- **Large work is planned as a series of pull requests, each leaving `main` working.** The owner reviews every pull request, and can't review one that replaces a service whole.
  - **The case:** on 2026-12-24, [#531](https://github.com/DetweilerRyan/split/pull/531) replaced one sync service with another in a single pull request of 12,186 added lines. The owner said: "this is such a massive pr and it's impossible for me to review". [#532](https://github.com/DetweilerRyan/split/issues/532) then tracked the same work as four pull requests, of 610 to 3,608 added lines. Each was reviewed and merged, the last on 2027-01-02.
  - **Why the issue lists the pull requests in order, with what each leaves working:** a session that takes one up learns from it what is on `main` already and what is a later one's to build. #532 was written so.
  - **Option not taken: a limit in lines.** No figure has a reason behind it, and generated code and a lockfile count for little of a review.
  - **Cost:** each pull request of a series is rebased when `main` moves, and a later one waits on an earlier one.
  - **Reopen when:** a pull request of a series is itself too large to review.
