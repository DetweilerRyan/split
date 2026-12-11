# Feature testing conventions

## What these conventions cover

A feature test checks what a system does for its user, through the interface that user has, in Gherkin scenarios. So far, this repository runs them with [Playwright Test](https://playwright.dev/docs/intro) through [playwright-bdd](https://vitalets.github.io/playwright-bdd/).

The rules under [Scenarios](#scenarios) and [Steps and the Screenplay](#steps-and-the-screenplay) are for the features playwright-bdd runs. So far, that's all of them. A set of features run another way says which of those rules it follows, in its kind's document. The rules in [Feature contracts for deep modules](#feature-contracts-for-deep-modules) apply to every deep module.

The user can be a person using the app, or a developer or an agent using a deep module. Each kind of feature test has its own document, listed in the [testing index](README.md). That document says:

- where its features live;
- what its actors can do;
- how it runs.

This document holds the rules those kinds share. [Testing conventions](testing-conventions.md) holds the rules every test follows.

## Scenarios

- **Write scenarios in the words of the feature's user,** such as the people at the table, or a developer using a tool.
- **Write a scenario only for what the whole system is needed to show.** Keep edge cases in the Vitest tests of the modules inside it.
- **Leave a feature's layout to `npm run format`,** table alignment included, and fix what `npm run lint` reports in it. Each set of features has its rules in a `.gplintrc`.
- **Every other `.gplintrc` copies the root `.gplintrc`'s structural rules:** change a structural rule in each of them.
- **Don't edit `.features-gen/`.** `bddgen` writes the Playwright tests there from the features, and git ignores it.

### Phrasing a feature

- **State the feature's jobs in its description, as job stories.** Write them as [Designing a UI](../../discovery/designing-ui.md#steps) says.
  - **Read the "I" as the feature's user:** a person, an assistant or a developer.
- **Put the scenarios for each business rule under a `Rule:`** that states the rule.
- **Title a scenario with its outcome, in the present tense,** such as "Each guest pays for what they ordered".
- **Prefer one When–Then pair per scenario:** one action, then its outcome. A `.gplintrc` fails on a second `When` keyword.
- **Avoid an `And` after a `When`, except when another actor's action, Claude's included, is the behaviour under test.**
  - **Make an action that only sets the scene a `Given`,** another actor's included.
  - **Otherwise, split a scenario whose actions each have an outcome worth checking.**
  - **When one actor's action is under test and another only looks at the result, make the looking part of the outcome.** For example: `When Claude books a table for six`, then `Then Alice sees the booking on opening the invite`.
  - **Name the looking action in any Then step that needs it, first or later,** such as `And Bob sees the booking on opening the invite`.
  - **Give each check step one wording.** Either it always names its looking action, or it never does and follows a step that already shows the page.
- **Treat each `And` after a `Then` as a Then step** in the rules on Then steps.
- **Name who sees the outcome in every Then step, and never two people in one step.** For example: `Then Alice sees Bob's claim on the fries`, then `And Bob sees Alice's claim on the fries`.
  - **For a tool, name its user's result in the outcome,** such as "Lee's build fails".
- **Keep a scenario to the steps its rule needs.**
- **Use real-looking data,** such as a margherita at $14.50 rather than "item 1".
- **Prefer five steps or fewer.** A scenario's steps are all of them, its `Background:`'s included; don't narrow what counts.
- **When a scenario has more than five, first fold its setup into a higher-level Given.**
  - **You may add a higher-level step when it replaces several existing steps.** That's the exception to [reusing an existing phrasing](#reusing-steps).
- **If it still has more than five, cut the checks that aren't essential to its rule,** and test them in the component's browser tests or stories instead.
  - **Before cutting a check, find the test or story that covers it, or add one.**
- **Or split the scenario by rule,** one rule to a scenario.
- **Never merge checks into a bigger Then step.** [Give a Then step one question and one assertion](#writing-a-step).
- **Say what the user does and gets, not how the system does it.**
- **Reword a step in its user's words if its wording would change with the implementation.**
- **Ban a new word for how the system is built in the `.gplintrc`.** Its `no-restricted-patterns` list fails on such words.
- **Move setup that every scenario in a feature or `Rule:` repeats into its `Background:`.**
- **Keep a `Background:` to four steps or fewer.** When it needs more, write higher-level steps.
  - **A Background's steps count toward each scenario's five, so keep it to one or two where you can.**

## Steps and the Screenplay

Steps follow the Screenplay pattern: **actors** use **abilities** to perform **tasks** and answer **questions**. A screenplay holds its cast in `fixtures.ts`, its actor in `actor.ts`, and its tasks and questions.

### Writing a step

- **Name an actor in every step, Claude included,** and get them with `actorCalled(name)`. The same name gives the same actor for the whole scenario. Each actor gets their abilities on first use.
- **Write steps in the third person.** Keep "I" for the job stories, never in a step.
- **Use a pronoun only when the step itself shows who it means.**
- **Avoid possessive pronouns in steps,** such as "Mia settles up" rather than "Mia pays her share".
- **Keep step definitions thin.** A step calls `actor.attemptsTo(...)` with tasks, or asserts on `actor.answer(...)` with a question. When a step needs one that doesn't exist, add it to the screenplay rather than doing the work in the step.
  - **A Then step whose outcome names a looking action performs that task, then asks its question.**
  - **Touch the interface only in tasks and questions.** What the actor does belongs in tasks, and what they read belongs in questions. A step holds no locators and no `page` calls.
  - **Build and change test data in tasks,** not in steps.
  - **Pass a data table's rows to a task as row objects from `hashes()`, unchanged.**
  - **Give a Then step one question and one assertion.** Put a second check in its own `And` step.
- **Give each closed set of domain words one custom parameter type,** such as `{course}` for starter, main or dessert. Check the word in the parameter type, not in the step.
- **Every step definition is used by some feature, and steps don't call other steps.**
  - **What fails:** running the features fails on a step with no definition, or one that two definitions match. `npm run lint` fails on a definition no feature uses, through `scripts/check-unused-steps.ts`.
  - **Removing a scenario:** delete any definitions only it used.
  - **Sharing behaviour between steps:** put it in a task or question, not in a call from one step to another.
- **Carry what an actor learns to a later step** with `remember` and `recall`, adding the key and its type to `Notes` in the screenplay's `actor.ts`.
- **Import `test`, `Given`, `When` and `Then` from the screenplay's `fixtures.ts` only.** `createBdd` works only with the `test` that playwright-bdd exports.

### Reusing steps

- **Before adding a step, reuse an existing phrasing, or generalise one with a parameter.**
- **Prefer one question for each thing the user reads.**
- **Reuse a thing's question in every step that reads it.**
- **Phrase a step used as both a Given and a When so it reads as either.** A past tense can serve both, such as "Bob joined the table". The keyword plays no part in matching a step to its definition.
- **When no one tense reads as both, use alternation for tense,** and for nothing else. This example shows only the syntax: `{word} joins/joined the table`.
- **Name a step file after a domain concept, never after a feature,** such as `reservations.steps.ts`. A concept that shares its name with a feature is fine.

## Feature contracts for deep modules

The code design principles' [_deep modules_](../code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) says what a deep module is. Its contract is what its callers give it and get back, which is the part that survives rewriting its internals.

- **Test a deep module's contract with Gherkin features,** written in its callers' words and kept beside it.
- **Drive the features through the module's own interface.** Run a program end to end, as a process. Drive a module used through code through its functions, which needn't be end to end.
- **Don't keep a second test of the same contract,** such as a `real` test of the program, beside the features.
- **The first deep module used through code sets up its own layout and runner,** with its rules in the document for its kind of test.

### Deciding a module is deep

What makes a module deep is how much its internals outweigh its interface, and nothing measures that. So whether a module is deep is the owner's call.

- **An agent that thinks a module is deep proposes it** in the issue or pull request. It says what the interface is, and what it hides.
- **Until the owner agrees, test it as any other module.** A script keeps its `real` test.

| Deep module               | Decided on                                              |
| :------------------------ | :------------------------------------------------------ |
| oxCrap, `scripts/oxcrap/` | [#65](https://github.com/DetweilerRyan/split/issues/65) |

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [feature-testing-conventions.meta.md](feature-testing-conventions.meta.md). Read it only when changing or questioning a rule here.
