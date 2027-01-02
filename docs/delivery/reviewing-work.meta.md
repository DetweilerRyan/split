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

- **One round, and one second round for the commits made after it, whatever they change.** A change made after the round otherwise reaches the owner with no independent read. On 2026-12-31 a round of [#542](https://github.com/DetweilerRyan/split/pull/542) read its first commits, and three later commits had none until a full round ran.
  - **A fix is such a change.** The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a fix to a round's findings that nobody read. [Answering a reviewer's findings](#answering-a-reviewers-findings) has the case.
  - **Option not taken: a second round only when the first found a correctness or security problem,** to check those fixes. It left a session to judge whether one was owed. The same retrospectives found a first round that reported two security problems, and no second round.
  - **Option not taken: a second round only when the later commits change a file that isn't Markdown.** It saves a reviewer on a pull request of documents. On 2026-12-31 the second round of #542 read 169 added lines of Markdown and 5 of code. Three of its six findings were in a rule written to answer the first round, and one was of middle severity ([its entry](https://github.com/DetweilerRyan/split/issues/545#issuecomment-8285460168)).
  - **Option not taken: a check after every commit that changes code.** It reads every fix, and costs a run for each commit. [#543](https://github.com/DetweilerRyan/split/pull/543), a draft on 2026-12-31, builds one.
  - **Option not taken: several full rounds.** Each found smaller things than the last, and each slowed the owner's cadence ([#329](https://github.com/DetweilerRyan/split/issues/329)).
  - **Why no third round:** the same cost. Whoever fixes a second round's finding checks the fix, since no reviewer reads it.
  - **Cost:** one more reviewer for a pull request changed after its round. On 2027-01-02, with the first round of #576 its last entry, [the review record](https://github.com/DetweilerRyan/split/issues/545) held eleven second rounds. They took 9.4 minutes and 202,000 tokens each, on average, and four had a finding of middle severity. A change made after the second round has no independent read.
  - **Reopen when:** a merged pull request has a fault in a commit made after its second round.
- **A round means an independent review.** The author's own reviews, before submitting and before pushing a revision, stay as they were. They cost no extra round trip.
- **The owner's review isn't a round,** after the review round on [#332](https://github.com/DetweilerRyan/split/pull/332). The limit is on reviews the session runs or asks for, not on the owner's own.
- **A coordinating session's check of an agent's branch isn't a round.** Counted as one, it would use up the pull request's first round, and leave the branch no independent review of its code.
- **Every pull request gets a round, whatever it changes.** A fresh agent can find what the author's own review misses. [Coordinating work's sidecar](coordinating-work.meta.md#reviewing) has the case.
  - **Option not taken: a round scaled to risk.** The coordinator would judge the risk each time. The case of the second round, above, shows what a rule that needs a judgment costs: nothing in that session's record weighs the choice.
  - **Option not taken: no round for a pull request that changes only Markdown,** for the lower cost. Most Markdown here is rules, and a fault in a rule reaches every session that follows it.
    - **What rounds found in rules:** on 2026-12-31 the two rounds of #542, almost all rule-writing, had thirteen findings. Three were of middle severity, and each was about a rule's wording or scope ([the first entry](https://github.com/DetweilerRyan/split/issues/545#issuecomment-8285459915)).
    - **A rule that had no round:** on 2027-01-01, [#550](https://github.com/DetweilerRyan/split/pull/550) merged a rule for builders at work at once. On its first use, that day, the tool [refused a builder every command](https://github.com/DetweilerRyan/split/pull/550#issuecomment-8292852376), and [#554](https://github.com/DetweilerRyan/split/pull/554) replaced the rule.
    - **What a round found in Markdown alone:** on 2027-01-02 the record held two first rounds of such pull requests. [#570's](https://github.com/DetweilerRyan/split/issues/545#issuecomment-8311182053) took 6 minutes and 141,903 tokens, for ten findings, two of middle severity. [#576's](https://github.com/DetweilerRyan/split/issues/545#issuecomment-8311501240) took 9 minutes and 214,003 tokens, for nine findings, one of middle severity.
  - **Cost:** a reviewer for every pull request, a one-line fix to a document included. On 2027-01-02, with the first round of #576 its last entry, the record held twelve first rounds. They took 10 minutes and 215,000 tokens each, on average.
  - **Reopen when:** the record's summary is posted. What the owner decides there says which rounds stay.
- **A session with no coordinator starts its own round, as a coordinator would.** No other session exists to start it, and the reviewer's fixed brief still keeps the author from writing one.
  - **Option not taken: the owner starts each such round.** It costs the owner a step for every pull request.

## The guides that govern the diff

- **A round's reviewer checks the diff against the guides that govern it, and chooses them from the diff.** The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541), on 2026-12-31, studied one pull request. Three of the owner's five rounds of feedback on it cited a rule a guide already held. Its reviewers read the guides their briefs listed, and [the briefs were the author's](coordinating-work.meta.md#reviewing).
  - **Where the steps come from:** the guide reviewer's brief on [#543](https://github.com/DetweilerRyan/split/pull/543), a draft on 2026-12-31. Its sidecar records trials on two commits. Asked row by row, a reviewer answered no for the types guide, whose row names adding a type. A heading of that guide then chose it.
  - **The reviewer reads the testing index when the engineering index's Testing row matches,** not only when the diff changes a test. That row also names a change with no test in it, which may owe one.
  - **It chooses each guide an index's opening lines name,** since such a guide has no row to answer. [A row's "Read when"](../prose/indexes-and-triggers.md#a-rows-read-when) says which guides those are.
  - **The reviewer reads each changed file's sidecar.** No index row names a sidecar, so choosing by rows never reaches one. It holds the reasons a change to its file could undo.
  - **It says when a change undoes a decision the sidecar records, or leaves the sidecar out of date.** Without this, it read the sidecar and no rule said what to report from it.
  - **Not taken from that brief, as a preference for a short check.** None was tried apart from the rest, so nothing here says what each is worth. That brief's own sidecar gives its reason for each:
    - prescribing no fix;
    - reading a newly imported module's usage document;
    - reporting a gap the diff tells of;
    - naming what already answers a breach;
    - saying what it couldn't check;
    - checking only what's committed, and saying when something isn't. The reviewer reads the pull request's diff as GitHub has it, so an uncommitted change isn't in front of it.
  - **Not taken, since [#543](https://github.com/DetweilerRyan/split/pull/543)'s gate needs them and this check has none:** that brief's closing line, and a run after every commit.
  - **Only a round's reviewer makes this check.** An author is asked to read the matching guides before it writes.
    - **Option not taken: every review makes it, the author's own included.** It lost to the cost of the reading.
  - **Cost:** the reading. In [one trial](../../.claude/agents/reviewer.meta.md#tools-and-model) the reviewer chose 12 guides, of 19,100 words.
  - **Reopen when:** the owner's feedback on a reviewed pull request still cites a rule a guide held.
  - **The "wrong" example is the case above,** with nothing of its named.

## What a round reports

- **A round's reviewer gives each finding a severity and a source, and counts the guides it read.** The coordinator's [record of each round](coordinating-work.meta.md#reviewing) needs all three, and only the reviewer has them.
  - **The case,** on 2026-12-31: the entries for the two rounds of [#542](https://github.com/DetweilerRyan/split/pull/542) left the source "not recorded", and one left the words read. Neither reviewer had been asked.
  - **The three severities are the record's own.** They are written here so a reviewer needs no second page.
  - **Option not taken: the coordinator grades each finding.** It would grade from a report, without the diff in front of it.
  - **Cost:** a severity is the reviewer's judgment, and nothing checks it.
  - **Reopen when:** the record's summary is posted. What the owner decides there says whether these lines stay.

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
