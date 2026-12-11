# Feature testing conventions: reasons and sources

Why the rules in [feature testing conventions](feature-testing-conventions.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file. The sources it cites are listed in [testing conventions' sidecar](testing-conventions.meta.md#sources), except those of [Phrasing and reusing steps](#phrasing-and-reusing-steps), which links its own.

## Gherkin and the Screenplay

Researched on 2026-11-21 and settled on [#55](https://github.com/DetweilerRyan/split/issues/55), for the end-to-end tests, which were the first feature tests; the owner's decisions are in [this comment on #55](https://github.com/DetweilerRyan/split/issues/55#issuecomment-7071299115).

- **Gherkin run by Playwright Test through playwright-bdd.** Approved by the owner in the session on 2026-11-21, with `@playwright/test` 1.65.0 and `playwright-bdd` 9.2.1.
  - **How it works:** playwright-bdd turns each feature into an ordinary Playwright test file, so traces, sharding, fixtures and the HTML report all still work ([playwright-bdd](testing-conventions.meta.md#playwright-bdd)).
  - **Not taken:** `@cucumber/cucumber` driving Playwright as a library. Cucumber would then run the tests, and Playwright's own reports and traces need plugins.
- **A Screenplay layer of our own,** chosen by the owner as "option A".
  - **Why:** a receipt is split by several people at once, which is a story about actors. The pattern also lets an actor hold an ability for an interface other than the browser ([Screenplay](testing-conventions.meta.md#screenplay)).
  - **Not taken: Serenity/JS** 3.49.0, the main TypeScript Screenplay library. `@serenity-js/playwright-test` pins `@playwright/test ~1.64.0`, and `@serenity-js/playwright` pins `playwright-core ~1.64.0`, while on 2026-11-21 the repository was on 1.65.0, and its Gherkin support runs through Cucumber ([Serenity/JS](testing-conventions.meta.md#serenity-js)).
  - **Not taken: page objects,** which most comparisons find simpler but less reusable once journeys span several users or interfaces.
  - **Reopen when:** the layer grows enough that maintaining it costs more than adopting a library that follows Playwright's releases.

## Linting and formatting features

Researched on 2026-11-22. The owner approved `@cucumber/gherkin-utils` 12.0.2 and `gplint` 2.6.1 in the session that day, to add to [PR #57](https://github.com/DetweilerRyan/split/pull/57).

- **Precedents:** the owner's `gol` and `gol2` repositories.
  - **`gol`** formats features with Prettier's `prettier-plugin-gherkin` and gates them with `gherkin-lint-plus`. Its config turns on every structure rule, plus `no-restricted-patterns` as a check that scenarios stay at domain altitude. It also has a report-only checker for duplicated step wording.
  - **`gol2`** lints Markdown beside oxfmt. Its rule is that only one tool formats, and the linter's style rules are pinned to what the formatter writes, because "the two tools rewrite each other's output".
- **Formatter: `@cucumber/gherkin-utils`,** Cucumber's own, the same project as the parser.
  - **Why:** oxfmt doesn't read `.feature` files. Cucumber's editor language server depends on the same library, so editors that use it should format the same way.
  - **In the editor:** on 2026-11-26, the dev container installed Cucumber's VS Code extension, `CucumberOpen.cucumber-official`, approved by the owner on 2026-11-22. It formats `.feature` files and links steps to their definitions. Version 1.12.1 was checked that day: updated 2026-11-07, about 473,000 installs, source in `cucumber/vscode`.
  - **Not checked:** which `@cucumber/gherkin-utils` version the extension bundles, because its code is minified, so its formatting isn't confirmed to match `npm run format`. `npm run format:check` decides.
  - **Its CLI has no check mode,** so on 2026-11-26 `scripts/format-features.ts` piped each file through it and compared the output.
  - **Not taken:** `prettier-plugin-gherkin`, `gol`'s choice. It would add Prettier as a second formatter beside oxfmt, and `gol`'s own move to oxfmt still kept Prettier for this reason.
- **Linter: `gplint`,** with `gol`'s rules and a list of banned implementation words. Why gplint, where each rule comes from, and the research behind the word list are in [`.gplintrc.meta.md`](../../../.gplintrc.meta.md).
- **Not taken: a checker for duplicated step wording** like `gol`'s. On 2026-11-22, two features didn't have enough steps to drift.
  - **Deferred again on 2026-12-10,** by the owner, when the [reuse rules](feature-testing-conventions.md#reusing-steps) were added. gplint 2.6.1 has no duplicate-step rule. playwright-bdd fails only on missing or ambiguous steps, not near-duplicates.
  - **Reopen when, until 2026-12-11:** near-duplicate steps keep appearing after the existing steps are refactored to the reuse rules. The owner's condition below replaced it.
  - **The owner's rejection of clone detectors bears on it,** on [#368](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626990179) on 2026-12-11. A checker for similar step wording carries the same risk, since its list reads as a to-do list. The owner asked for that decision to be weighed if the checker is proposed, and set the condition: "keep it deferred unless near-duplicate steps start causing problems" ([#368](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626990179)). [Clone detectors, tried and rejected](../code-design-principles.meta.md#clone-detectors-tried-and-rejected) has the evidence.

## Shared `.gplintrc` rules

- **Every other `.gplintrc` copies the root's structural rules,** decided on [#65](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227) for oxCrap's features, because gplint 2.6.1 can't extend another config.

## Unused step definitions fail lint

- **The rule:** every step definition is used by some feature, and steps don't call other steps. On 2026-11-26, a lint script enforced the first half, and the second half keeps it free of its usual false positive.
- **Where the reasons are:** the decision, the research behind it, and how the script works are in [`scripts/check-unused-steps.meta.md`](../../../scripts/check-unused-steps.meta.md).

## Feature contracts

**The definition of a deep module lives in [code design principles](../code-design-principles.md)' _deep modules_,** since #115, at the owner's request. Why it covers more than dev tools is in [that document's sidecar](../code-design-principles.meta.md#added-on-115). The owner also asked, on #66, that "deep modules in general will leverage bdd", so [Feature contracts for deep modules](feature-testing-conventions.md#feature-contracts-for-deep-modules) sets up features for them. The program kind is set up in tooling testing's "A deep module that's a program", as on 2026-11-26 oxCrap was the only one.

**Whether a module is deep is the owner's call.** A second draft listed checks for when a script is deep: its own folder, a README describing its interface, and modules with unit tests. The owner said in [review](https://github.com/DetweilerRyan/split/pull/66#discussion_r4668423016) that "a script may check all three of them but still not be a deep module", and "really, the only definition is that the complexity ratio from a modules interface to it's internals exceeds a certain threshold". They went on: "in lieu of measuring the complexity ratio we'll just have to leave the deep module distinction to a judgment call made by the owner with input from an agent." So an agent proposes, and the owner decides. The table of deep modules records each decision. The owner decided oxCrap was deep on [#65](https://github.com/DetweilerRyan/split/issues/65), on 2026-11-23.

**Why features for a deep module's contract:** the contract (what you write, what the check reports, what it exits with) is the interface that survives a rewrite. Later, on 2026-11-23, replacing oxlint with oxCrap's own counter in #64 left the end-to-end tests intact apart from their numbers.

**What the pilot measured on 2026-11-23,** replacing oxCrap's `real` test:

- **Size:** the 29 tests were one 500-line file. The contract became 35 scenarios in 419 lines of features, plus 366 lines of steps, screenplay and config and a 52-line `.gplintrc`. That's about 1.6 times the lines: the features are longer than the test code they replace, and the glue is new.
- **The steps reuse well:** 17 step definitions serve all 35 scenarios. The first 2 scenarios needed 7; the other 33 needed 10 more, and most needed none.
- **Adding a scenario** usually means editing one feature file and nothing else.
- **They catch real breaks:** with the CLI's findings made to exit 0 and its help line reworded, 9 scenarios failed, exactly the ones asserting a failing check or a help line.
- **Gherkin cost two things:**
  - A `{string}` parameter can't hold double quotes, so messages quoting a name go in DocStrings.
  - The 110-character step limit sends long messages there too.
- **Every assertion the old test made is kept,** word for word. A test that made several runs became one scenario per run, since a scenario has one When.

## Phrasing and reusing steps

Researched on 2026-12-10. The owner approved, in the session that day:

- adopting the phrasing conventions;
- the nine reuse rules;
- writing the conventions now, and refactoring the existing steps to match later;
- deferring the checker for duplicated step wording, as [Linting and formatting features](#linting-and-formatting-features) records.

Later that day, on [#343](https://github.com/DetweilerRyan/split/pull/343), the owner answered the open points with three decisions:

- the interaction exception for an `And` after a `When`, with no new lint;
- avoiding possessive pronouns in steps;
- accepting the rules reworded or added in review.

That acceptance adjusted three of them: one question per thing read, the `Background:` rule, and the interaction exception.

Quotes marked "summarised" were summarised by a research agent. Check them against the source before quoting them exactly.

### Phrasing a feature

- **Job stories in the feature's description.** [Designing a UI](../../discovery/designing-ui.md) owns how a job story is written, and its sidecar says why job stories.
  - **Why the description:** Cucumber ignores a feature's description at runtime, so it can hold free text ([Gherkin reference](https://cucumber.io/docs/gherkin/reference/)).
  - **Why "I" is fine there but not in steps:** the job story is the user's voice; a step names who acts.
- **A `Rule:` per business rule.** `Rule:` groups the scenarios that illustrate one business rule ([Gherkin reference](https://cucumber.io/docs/gherkin/reference/); [Nagy and Rose, ch. 8](https://www.manning.com/preview/effective-behavior-driven-development/chapter-8)). Example Mapping lays a story out as rules, examples and questions, and many rules mean the story should be sliced ([Example Mapping](https://cucumber.io/blog/bdd/example-mapping-introduction/)). So the jobs live in the description, and rules group the scenarios under them. playwright-bdd 9.2.1 and gplint 2.6.1 both accept `Rule:`, checked locally on 2026-12-10.
  - **A `Background:` under a `Rule:`:** checked on 2026-12-10 with a scratch feature outside the repository. gplint 2.6.1 and the feature formatter accept it, and gplint still fails a `Background:` over a single scenario. playwright-bdd 9.2.1's generator renders it inside that rule's `describe`, so it runs before that rule's scenarios only.
- **Outcome titles in the present tense,** as in Cucumber's own examples, such as "Free subscribers see only the free articles" ([Writing better Gherkin](https://cucumber.io/docs/bdd/better-gherkin/)).
- **One When–Then pair per scenario** ([SmartBear, best practices](https://support.smartbear.com/cucumberstudio/docs/tests/best-practices.html); [Automation Panda, writing good Gherkin](https://automationpanda.com/2017/01/30/bdd-101-writing-good-gherkin/), an opinion).
- **Avoid an `And` after a `When`, except for an interaction.** An `And` after a `When` is a second action. When another person's action is the behaviour under test, the owner allowed it on 2026-12-10.
  - **Claude counts as another actor,** and an actor who only looks at the result does so in the outcome. Both were the session's call in review on #343, on 2026-12-10.
  - **A Then step that names a looking action performs it, then asks its question.** Without this, the looking would break the thin-step rule. It was the session's call in the second review on #343.
  - **The looking action in any Then step, not the first only.** The first-only rule forced [#356](https://github.com/DetweilerRyan/split/pull/356) to write a second wording of the room's title step, with the looking action added. In a Claude Code session on 2026-12-11, the owner chose "Name them in every Then", described as "Every Then names who sees it ... the looking step is reused, no second wording."
    - **One wording per check step:** with the action allowed in any Then, a step could still have a wording with it and one without. Review on [#360](https://github.com/DetweilerRyan/split/pull/360) asked for one; the session chose "always names it, or never does".
    - **Left out until a scenario needs it:** a rule that performing a looking action again changes nothing, and a guard for it in the task that opens a menu. On 2026-12-11, the task that opens a room link reloaded the page each time, so the rule wasn't true, and no scenario opens a menu twice. Review on #360 found it.
    - **Not taken:** keeping the first-only rule, with its second wordings.
  - **Liz Keogh:** "Sometimes – very occasionally – we need more than one when". In her comments, she calls two Whens in an interaction "valid BDD" ([On multiple Givens, Whens and Thens](https://lizkeogh.com/2019/05/06/on-multiple-givens-whens-and-thens/)).
  - **Serenity BDD** shows scenarios where several actors act in turn ([advanced patterns](https://serenity-bdd.github.io/docs/cucumber/advanced-patterns)).
  - **SmartBear** allows two or three `And` steps (summarised; [best practices](https://support.smartbear.com/cucumberstudio/docs/tests/best-practices.html)).
  - **Who sees the outcome, named in every Then step, and never two people in one step,** so an interaction's scenario says who sees what. Each step keeps one assertion. On 2026-12-10, the root `.gplintrc`'s `use-and` failed on a repeated `Then`, so the second person's step is an `And`.
  - **Why a default, not a lint:** checked in gplint 2.6.1 on 2026-12-10, it has no inline or per-file disable, only `.gplintignore`. A strict lint couldn't give interactions an exception.
- **Strong defaults, not bans.** One When–Then pair and five steps were softened to "prefer" on 2026-12-10, as the session's call on #343. That follows [design principles](../../user-experience/design-principles.md)' stance that "never" is kept for invariants, hard technical facts and definitions.
  - **Five steps stays a preference.** Asked on #360 whether "prefer five" or "never raise the limit" holds, the owner answered "A strong default" on 2026-12-11. So the only "never" in the five-step rules is merging checks into a bigger Then. How steps are counted is a definition, so it's stated as one.
- **Steps the rule needs, real-looking data, five or fewer where possible:** from BRIEF ([Rose, Keep your scenarios BRIEF](https://cucumber.io/blog/bdd/keep-your-scenarios-brief); [Nagy, clean up bad BDD scenarios](https://gasparnagy.com/2019/05/clean-up-bad-bdd-scenarios/)). It asks for business language, real data, intention-revealing, essential, focused and brief scenarios, ideally five steps or fewer ([Nagy and Rose, ch. 7](https://www.manning.com/preview/effective-behavior-driven-development/chapter-7)).
- **What to do when a scenario passes five steps,** decided in a Claude Code session on 2026-12-11. Five steps pulled against one question and one assertion per Then step, when a scenario checked several things; [#356](https://github.com/DetweilerRyan/split/pull/356) left nine scenarios over five.
  - **The options offered:** count only the Givens and the When; merge checks into one Then step; or split the scenario.
  - **The owner asked "what would the research advise".** BRIEF's answer is two of its letters: **Essential**, leave out details that don't illustrate the rule, and **Focused**, one rule per scenario ([Rose](https://cucumber.io/blog/bdd/keep-your-scenarios-brief); [Nagy](https://gasparnagy.com/2019/05/clean-up-bad-bdd-scenarios/)). The owner answered "Adopt it".
  - **The order, set by the owner with "A strong default" on #360:** first fold setup into a higher-level Given, then cut checks that aren't essential to the rule into browser tests or stories, or split the scenario by rule.
  - **A higher-level Given may be new when it replaces several existing steps.** Otherwise it would clash with reusing an existing phrasing, as #356 found for a feature's four-step Background.
  - **Not taken:** counting only Givens and the When, which narrows what counts; and a bigger Then, which hides which check failed.
- **What, not how.** Cucumber's test for a declarative step is "Will this wording need to change if the implementation does?" ([Writing better Gherkin](https://cucumber.io/docs/bdd/better-gherkin/)). It merged with the existing rule "When a feature names how the system is built, reword it in its user's words", rather than becoming a second rule.
- **A `Background:` of four steps or fewer.** Cucumber suggests higher-level steps for a background longer than four lines ([Gherkin reference](https://cucumber.io/docs/gherkin/reference/)). BRIEF also counts lines. The rule says steps, since a step's table or DocString isn't a separate action. A `Background:` runs before every scenario in its feature, so it holds only setup they all repeat. "`Background` is also supported at the `Rule` level", where it runs before that rule's scenarios ([Gherkin reference](https://cucumber.io/docs/gherkin/reference/)).
  - **One or two steps where you can:** a reader sees the `Background:` and each scenario together, so its steps count toward the five. It was the session's call in the fourth review on #343, on 2026-12-10.
  - **No threshold of three scenarios.** The approved list had one; the owner dropped it on 2026-12-10, to follow Cucumber's reference.

### Writing a step

- **Third person, an actor named in every step, pronouns only when unambiguous** ([Nagy and Rose, ch. 9](https://www.manning.com/preview/effective-behavior-driven-development/chapter-9)). Never mix "I" with the third person ([SmartBear, best practices](https://support.smartbear.com/cucumberstudio/docs/tests/best-practices.html)). It tightened the existing rule to name an actor in every step, Claude included. Checked in the features on 2026-12-10: some steps had Claude act without an actor.
  - **No possessive pronouns:** a possessive changes with the actor, so `{word} pays her share` is wrong for Bob. Alternation could cover it, but alternation stays for tense. The owner chose this on 2026-12-10.
- **Data, the interface and assertions stay out of steps.** In the Screenplay, tasks are "the primary component of code reuse", and the advice is to "Model the expected process, not the existing implementation" ([Serenity/JS, Screenplay pattern](https://serenity-js.org/handbook/design/screenplay-pattern/); [InfoQ, Beyond Page Objects](https://www.infoq.com/articles/Beyond-Page-Objects-Test-Automation-Serenity-Screenplay/)). A step that builds data, uses locators or makes several assertions can't be reused by a step phrased differently. These tightened the existing rule to keep step definitions thin, with the work in rich tasks.
- **A second check in its own `And` step.** The owner's approved list said "extra checks go in the question". Review on #343 moved a second check to its own step. Checked in the code on 2026-12-10: an end-to-end question returns a `Locator`, which holds no checks.
- **Custom parameter types for closed sets of domain words** ([Cucumber expressions](https://cucumber.io/docs/cucumber/cucumber-expressions/)). Checking the word once in the type takes the check out of every step that uses it.
  - **Not an `{actor}` type:** checked in playwright-bdd 9.2.1's types on 2026-12-10, a parameter type's transformer gets only the matched strings. So it can't return the scenario's actor, and steps keep `actorCalled(name)`.

### Reusing steps

- **Phrase for Given and When alike.** Cucumber and playwright-bdd don't use the keyword to match a step ([Gherkin reference](https://cucumber.io/docs/gherkin/reference/); [playwright-bdd, keywords matching](https://github.com/vitalets/playwright-bdd/blob/main/docs/writing-steps/keywords-matching.md)). Alternation such as `joins/joined` covers tense; it needs no spaces around the slash ([Cucumber expressions](https://cucumber.io/docs/cucumber/cucumber-expressions/)).
- **Step files by domain concept.** Cucumber lists feature-coupled step definitions, and conjunction steps, as anti-patterns, and groups steps by domain concept ([anti-patterns](https://cucumber.io/docs/guides/anti-patterns/); [step organization](https://cucumber.io/docs/gherkin/step-organization/)). End-to-end and tooling testing's file tables changed to `<concept>.steps.ts` to match.
- **Reuse or generalise before adding, one question per thing read.** The second is a preference, as the owner asked on 2026-12-10. The audit below found most steps used once.

### The audit

- **Checked in the step definitions on 2026-12-10:** one scenario uses 29 of 43 end-to-end definitions (67%), and 6 of 22 for oxCrap (27%). Neither defines a custom parameter type.
