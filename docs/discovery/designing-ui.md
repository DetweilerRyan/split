# Designing a UI

How to design a screen, or a change to one, from the jobs it serves to stories the owner approves. Wiring the design into the app is [Delivery](../delivery/README.md)'s.

## Before you start

- **Work on a branch, as [Starting work](../delivery/starting-work.md) says.** The feature file, the stories and the owner's decisions all land on it.
- **Follow the [product guidance](../../AGENTS.md#product-guidance)** in every option: mobile-first, and important status easy to find on a small phone.

## Steps

1. **Write the jobs as job stories:** "When … I want to … so I can …". Write one for each situation the screen serves, in the issue, such as "When I leave the table early, I want to settle my share first, so I can go without holding anyone up."
2. **List the states a person can be in, before drawing anything.** This list is the one the feature file, the sketches and the stories all cover.
   - **Write them as one union,** each case named in the words the person would use, as [A domain state's name](../engineering/naming.md#a-domain-states-name) says.
   - **Give each case only what's true in it,** as [_honest types_](../engineering/code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen) says.
   - **Leave how the app learns the state out of the union,** such as a sync library's status, as [_core and shell_](../engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says.
3. **Write the feature file first,** as [Feature testing conventions](../engineering/testing/feature-testing-conventions.md) says. Ask the owner to review it before any code.
4. **Sketch options on a Claude Design canvas,** one artboard for each option.
   - **Draw every state from the union** in each option.
   - **Draw each option at 320px as well as 390px,** a small phone and the stories' default.
   - **Judge each option against the job stories,** and say which jobs it serves worse.
5. **Narrow the options with the owner.** Offer two or three, with what each gives up, and let the owner choose.
   - **Record each decision as a comment on the issue,** with its date and a link to the artboard it chose.
   - **Decide low-stakes choices yourself, and list them in the same comment** as the session's calls, which the owner can overrule.
6. **Build the chosen design as Storybook stories,** one for each state in the union, as [Stories](../engineering/stories.md) says. Show them with `/ui-review`, and record the owner's approval on the issue.
7. **Hand off to Delivery for wiring.** Connect the components to the app's data, following the [delivery procedures](../delivery/README.md) from the stage the branch is at.

## Changing this document

The reasons for these steps, and the case behind them, are in [designing-ui.meta.md](designing-ui.meta.md). Read it only when changing or questioning a step here.
