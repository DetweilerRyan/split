# Designing a UI

How to design a screen, or a change to one, from the jobs it serves to stories the owner approves. Wiring the design into the app is [Delivery](../delivery/README.md)'s.

## Before you start

- **Work on a branch, as [Starting work](../delivery/starting-work.md) says.** The feature file, the stories and the owner's decisions all land on it.
- **Follow the [user-experience design principles](../user-experience/design-principles.md)** in every option, and each topic document their [index](../user-experience/README.md) lists whose "Read when" matches.

## Steps

1. **Write the jobs as job stories:** "When … I want to … so I can …". Write one in the issue for each situation the screen serves. For example: "When I leave early, I want to settle what I owe first, so I can go." [_Just in time_](../user-experience/design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it) and [_earned features_](../user-experience/design-principles.md#6-earned-features-add-only-what-a-current-job-needs) decide from them.
   - **Make the situation concrete,** such as "When the waiter brings one bill for six".
   - **Leave the interface out of "I want to".** Say what the person wants done, not the screen that does it.
2. **List the states a person can be in, before drawing anything.** The feature file, the sketches and the stories all cover this one list.
   - **Write them as one union,** each case named in the words the person would use, as [A domain state's name](../engineering/naming.md#a-domain-states-name) says.
   - **Give each case only what's true in it,** as [_honest types_](../engineering/code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen) says.
   - **Leave how the app learns the state out of the union,** such as a sync library's status, as [_core and shell_](../engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says.
3. **Write the feature file first,** as [Feature testing conventions](../engineering/testing/feature-testing-conventions.md) says. Ask the owner to review it before any code.
4. **Sketch options on a Claude Design canvas,** one artboard for each option.
   - **Draw every state from the union** in each option.
   - **Draw each option at each phone width [Viewing them](../engineering/stories.md#viewing-them) names.**
   - **Judge each option against the job stories,** and say which jobs it serves worse.
5. **Narrow the options with the owner.** Offer two or three, with what each gives up, and let the owner choose.
   - **Record each decision as a comment on the issue,** with its date and a link to the artboard it chose.
   - **List the choices you made yourself in the same comment,** as the session's calls. [Deciding or asking the owner](../delivery/submitting-work.md#deciding-or-asking-the-owner) says which those are.
6. **Build the chosen design as Storybook stories,** one for each state in the union, as [Stories](../engineering/stories.md) says. Show them with `/ui-review`, and record the owner's approval on the issue.
7. **Hand off to Delivery for wiring.** Connect the components to the app's data, following the [delivery procedures](../delivery/README.md) from the stage the branch is at.

## Changing this document

The reasons for these steps, and the case behind them, are in [designing-ui.meta.md](designing-ui.meta.md). Read it only when changing or questioning a step here.
