# Reviewing work: reasons and sources

Why the rules in [reviewing work](reviewing-work.md) are as they are, and the cases behind them. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

- **A document of its own.** On 2026-11-21 the owner split reviewing out of [submitting work](submitting-work.md), then named `pull-requests.md`. Reviewing is a different reader's task at a different moment from submitting, and the [workflow index](README.md) is arranged by when a procedure is read.
- **Every session reviews its own work before opening the pull request.** The owner asked for this on [#47](https://github.com/DetweilerRyan/split/pull/47#discussion_r4653452404) on 2026-11-21, which makes reviewing a regular stage of the workflow as well as the starting point for a separate reviewer. So it comes before submitting in the workflow index, and [submitting work](submitting-work.md) begins with it. Both kinds of review run the same checks, so a finding means the same thing whoever makes it.
- **The whole branch, not the last change.** A self-review that reads only the latest commit misses what earlier commits on the branch did, and a reviewer reads the whole pull request.
- **A pull request's reading order is the reviewer's rule,** so [coordinating work's sidecar](coordinating-work.meta.md#when-you-are-the-reviewer) has its reasons.

## New and moved modules

- **Asked for by the owner** ([feedback](https://github.com/DetweilerRyan/split/pull/75#issuecomment-7110046332)): "yes, add the check to reviewing-work".
- **The case behind it,** on #75, merged on 2026-11-23: the session moved oxCrap's recursion counting into a new module, `recursion.ts`.
  - **The old file's property test only ever checked a function calling itself.** The session assumed it still covered the new module.
  - **A review found that the counting matched calls to the wrong functions.** It said the property couldn't catch that, and the session answered with example tests for the cases the review named.
  - **The owner then suggested a property test.** It caught three seeded breaks, each shrunk to a one- or two-function case.
  - **The owner's question:** "do you think the property tests for recursion.ts are warrented? and if so, why didn't you add them yourself especially since it was originally implemented in a file that was property tested."
- **Why at review:** the property-test guidance says when one is warranted. But the moment to ask is when code lands somewhere new, and an author fixing findings is focused on the findings. Reviewing your own work happens before every pull request and revision, so the check runs then.
- **Why "a test that can":** an example test fixes the case a finding names. A finding that the tests can't catch a bug is about the tests, not that one case.

## Changed test expectations

- **The rule comes from Kent C. Dodds's [`autopilot` verification guide](https://github.com/kentcdodds/kcd-skills/blob/main/skills/autopilot/references/verification.md):** "Reviewers (AI and human) check every changed test expectation against the PR's intent. When a PR changes an assertion alongside the code it tests, the PR body says why." Added on [#38](https://github.com/DetweilerRyan/split/issues/38), which the owner approved.
- **Why it matters:** a test changed in the same pull request as the code it tests can hide a regression. The code broke, and the test was edited until it agreed. A reason tied to the pull request's intent is what separates a deliberate change from that.
- **The first case:** On 2026-11-21, [#37](https://github.com/DetweilerRyan/split/pull/37) narrowed the first-render assertion of `useActiveIdentity`'s tests from an exact list of renders to "the first render has the identity, and none is empty". It gave the reason: a re-render with the same identity after saving the fallback. The narrowed assertion still failed against the original, effect-based hook, which showed it kept catching what it was for.

## Mutants only a property kills

- **A pointer, not the rule:** on #254 and #256, mutants only a property killed got no example test until the owner asked. So the review names it as a finding, and [property testing](../engineering/testing/property-testing.md) owns the rule. Its reasons are in [property testing's sidecar](../engineering/testing/property-testing.meta.md#where-the-rules-came-from).

## Review rounds

- **One round, and a second only for a correctness or security problem,** since the owner's alpha decisions of 2026-12-10, on [#329](https://github.com/DetweilerRyan/split/issues/329). Before, a pull request could go through several rounds of independent review, each finding smaller things, and each round slowed the owner's cadence. The session fixes and checks the other findings itself.
- **A round means an independent review.** The author's own reviews, before submitting and before pushing a revision, stay as they were. They cost no extra round trip.
- **What would reopen it:** a merged pull request whose bug a second round would have caught, of a kind other than correctness or security.
- **The owner's review isn't a round,** after the review round on [#332](https://github.com/DetweilerRyan/split/pull/332). The limit is on reviews the session runs or asks for, not on the owner's own.
- **A coordinating session's check of an agent's branch isn't a round.** Counted as one, it would use up the pull request's one round, and leave the branch no independent review of its code.
- **A pull request that changes code gets one round, and one that changes only Markdown gets none.** A fresh agent can find what the author's own review misses. [Coordinating work's sidecar](coordinating-work.meta.md#reviewing) has the case.
  - **Option not taken: a round scaled to risk.** The coordinator would judge the risk each time. The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a session that owed a second round by rule and ran none. Nothing in its record weighs the choice.
  - **Why none for Markdown:** a preference for the lower cost over a second reader for prose. The second retrospective measured one review of code at 8 minutes and 170,000 tokens.
  - **Cost:** a document's faults reach the owner with no second reader. On 2026-12-31 a fresh agent's review of a change to [coordinating work](coordinating-work.md) found six faults ([#542](https://github.com/DetweilerRyan/split/pull/542)).
  - **Reopen when:** the owner's feedback on a pull request that changed only Markdown cites a rule a guide held.
- **Code is any file but Markdown.** [#543](https://github.com/DetweilerRyan/split/pull/543), open on 2026-12-31, draws the same line for its check, so "code" means one thing in both.
- **A session with no coordinator starts its own round, as a coordinator would.** No other session exists to start it, and the reviewer's fixed brief still keeps the author from writing one.
  - **Option not taken: the owner starts each such round.** It costs the owner a step for every pull request.

## Answering a reviewer's findings

- **Each finding gets one of four answers: fix, contest with evidence, escalate, or decline as a nit.** A finding otherwise arrives as a task. The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, one script that answered all eight of a review's findings 51 seconds after it reported. Two of its edits were limits the review had suggested and no guide asked for.
  - **Where the four come from:** "Four Producer Verdicts for Resolving Reviewer Findings" ([agentpatterns.ai](https://agentpatterns.ai/code-review/resolving-reviewer-findings/index.md), read on 2026-12-31). It describes one project's review workflow, and says its source reports no measurement of how often a contest was right.
  - **Why a contest cites a file or a recorded decision:** the same page says a contest must be checkable, and that "This was intentional" is not evidence.
  - **A finding can be wrong:** "Check That a Review Warning Applies Before Fixing It" ([agentpatterns.ai](https://agentpatterns.ai/code-review/warning-applicability-before-fix/index.md), read on 2026-12-31) reports one study of 74 merged pull requests. Its coders judged 57 of 93 security warnings likely inapplicable. They found 7 changes made for a warning that appear to have broken working code. Both coders were the study's authors.
  - **Cost:** nothing checks an answer. A contest can close a real fault, and the description is its only record.
  - **Reopen when:** the owner reports a fault that a contested or declined finding had named.

## What the issue prescribed

- **The owner's decision on [#368](https://github.com/DetweilerRyan/split/issues/368),** after a retrospective on 2026-12-11.
- **The case,** found in the retrospective on 2026-12-11: [#363](https://github.com/DetweilerRyan/split/pull/363)'s issue prescribed its code changes, and its "Done when" was a tool's count. The review checked the work against the issue, so it didn't question the merges the issue itself asked for. The owner had three undone, as [the principles' sidecar](../engineering/code-design-principles.meta.md#earned-complexitys-duplication-test) records.
- **Why at review:** the author may follow an instruction it should have left out. The review is the next chance to catch it. [Submitting work](submitting-work.md#deciding-or-asking-the-owner) has the rule for the author.
- **The "wrong" example is the case above,** with its names made up.

## Rules that record an owner's decision

- **The owner added it to [#368](https://github.com/DetweilerRyan/split/issues/368) on 2026-12-11** ([comment](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626793956)), from the retrospective on a typing question left for [#369](https://github.com/DetweilerRyan/split/issues/369).
- **The case,** found in the same retrospective on 2026-12-11: on [#159](https://github.com/DetweilerRyan/split/pull/159) the owner chose true dependency inversion. The rule written for it, "typed by interfaces it declares", let through a type written in the sync layer's terms. Nothing showed the option the owner rejected, so nothing tested the wording against it. The full case is in [the principles' sidecar](../engineering/code-design-principles.meta.md#dependency-inversion-below-a-root-369).
- **Why a "wrong" example:** it states what the decision rules out, so a reader can check the wording against it. A rule without one can be read to allow the option the owner turned down.
- **Why in both places:** [revising work](revising-work.meta.md) is where a decision becomes a rule, and the review checks the author did it.
