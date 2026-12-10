# User-experience design principles

Eight principles for deciding what a person sees, hears and taps in SplitSmart. Each says how to decide, with the reason, so it applies to cases nothing below names. The detailed rules live in the topic documents each one links to.

Design mobile first, in the existing interface's visual language. Use a clear hierarchy, compact layouts and touch-friendly controls, and keep important status easy to find on a small screen.

Apply the principles to what your task designs or changes. Don't redesign other screens to fit them unless the task asks. Not all existing screens follow them yet, so follow the principle, not the nearest screen.

| #   | Name                                                                                                              | Principle                                                                                                |
| :-- | :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| 1   | [Calm](#1-calm-the-layout-moves-only-for-the-persons-own-tap)                                                     | The layout moves only for the person's own tap; values others change update in place, where they'll look |
| 2   | [Honest interface](#2-honest-interface-show-whats-true-and-offer-what-works)                                      | Show what's true, and offer what works                                                                   |
| 3   | [Plain words](#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers)                                 | One meaning, in table talk, for eyes, ears and fingers                                                   |
| 4   | [Just in time](#4-just-in-time-put-each-action-where-and-when-the-job-needs-it)                                   | Put each action where and when the job needs it                                                          |
| 5   | [Any phone, across the table](#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite) | Design for 320px in any grip, and for the person opposite                                                |
| 6   | [Earned features](#6-earned-features-add-only-what-a-current-job-needs)                                           | Add a screen, control or state only when a current job needs it                                          |
| 7   | [One shared table](#7-one-shared-table-everyone-sees-the-same-room)                                               | Everyone sees the same room, and your own taps never wait or get lost                                    |
| 8   | [Accessibility](#8-accessibility-everything-works-by-any-sense-and-input)                                         | Everything works for everyone, by any sense and input                                                    |

Refer to a principle by its name.

## 1. Calm: the layout moves only for the person's own tap

The layout moves only for the person's own tap; values others change update in place, where they'll look. A screen that shifts under someone else's change makes a person lose their place, or tap the wrong thing.

A change others cause may move or displace things when moving is how it's made visible. How much it moves must match how much it matters to the person. Faces arriving in Share are the example: they confirm that people really joined, and show that the room is live, so later updates from others don't surprise. Routine updates, such as a claim, a total or a name, change in place.

Decide by asking whether this person's own tap caused the change. If not, ask whether how much it moves matches how much it matters. [Layout and motion](layout-and-motion.md#what-may-move) says what follows when it didn't, and [Feedback and states](feedback-and-states.md#interrupting) when to interrupt.

Apply it by:

- **Keeping the layout still for routine changes others cause,** and moving it only in proportion for the rest, as [Layout and motion](layout-and-motion.md#what-may-move) says.
- **Offering undo rather than asking to confirm,** as [Feedback and states](feedback-and-states.md#interrupting) says.
- **Never singling anyone out in front of the table,** as [Wording](wording.md#people) says.

## 2. Honest interface: show what's true, and offer what works

Show what's true, including the money, and offer what works or will work, saying when. A person acts on what the screen shows, so a state, cue or control that isn't true costs them a wrong move.

Decide by asking whether every visible state, cue and control would survive the person acting on it. The money is the main case: what everyone owes always adds up to the bill, where the person can see it, with any rounding shown.

Apply it by:

- **Designing the empty, full, offline and error states,** as [Feedback and states](feedback-and-states.md#states) says.
- **Leaving out a control that can't work,** and explaining one that will work later, as [Feedback and states](feedback-and-states.md#controls) says.
- **Showing who is in the room only as far as this phone knows,** as [Sync and collaboration](sync-and-collaboration.md#presence) says.

## 3. Plain words: one meaning, in table talk, for eyes, ears and fingers

Give each thing one name, in the words friends at a table use, and the same name to sight, sound and touch. A person who meets two words for one thing, or hears different words than they see, has to stop and translate.

Decide by asking whether a friend at the table would say it, and whether a screen reader hears the visible words first.

Apply it by:

- **Using the glossary's term for each concept,** as [Wording](wording.md#terms) says. Code names follow [Naming](../engineering/naming.md) instead.
- **Saying what happened, then what to do,** as [Wording](wording.md#messages) says.
- **Starting each control's accessible name with its visible text,** as [Accessibility](accessibility.md#names) says.

## 4. Just in time: put each action where and when the job needs it

Put each action where and when the job needs it, with one destination. A screen that offers everything at once buries the one thing the person came to do.

Decide by naming the job story the action serves at that moment. If none does now, put it behind one level of disclosure, such as a menu. Give every way into the same task the same destination, such as one dialog.

Apply it by:

- **Writing the job stories first,** as [Designing a UI](../discovery/designing-ui.md#steps) says.
- **Letting new things appear only on the person's own action or on load,** as [Layout and motion](layout-and-motion.md#what-may-move) says.

## 5. Any phone, across the table: design for 320px in any grip and the person opposite

Design for a 320px phone held in any grip, in either hand, and for the person across the table. People pass a phone round, or hold it up to be scanned.

Decide by checking that the screen reflows at 320px and that its targets are big enough. Then ask whether a second person could read or scan it at arm's length.

Apply it by:

- **Fitting a narrow phone,** as [Layout and motion](layout-and-motion.md#fitting-a-narrow-phone) says, at the widths [Viewing them](../engineering/stories.md#viewing-them) names.
- **Sizing every target,** as [Accessibility](accessibility.md#targets) says.
- **Designing for the person opposite,** as [Layout and motion](layout-and-motion.md#across-the-table) says.

## 6. Earned features: add only what a current job needs

Add a screen, control or state only when a current job needs it, not one you expect. Each addition is something every person has to read past.

Decide as [_earned complexity_](../engineering/code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) does for code: a current job, not an expected one. Simple to use may take more work behind one screen.

Apply it by:

- **Naming the job story an addition serves** in the issue, as [Designing a UI](../discovery/designing-ui.md#steps) says.
- **Showing a state a person can reach, however rare,** with the least that's still true, as [Feedback and states](feedback-and-states.md#states) says.

## 7. One shared table: everyone sees the same room

Everyone sees the same room. Your own taps never wait and never get lost. The room is the table's shared record, so it has to agree on every phone.

Decide by asking whether two people acting at once, or one offline, end up seeing the same truth.

Apply it by:

- **Showing a person's own change at once,** as [Sync and collaboration](sync-and-collaboration.md#your-own-changes) says.
- **Showing whose claim each one is,** as [Sync and collaboration](sync-and-collaboration.md#other-peoples-changes) says.
- **Keeping a newcomer out of the room until they've said who they are,** as [Sync and collaboration](sync-and-collaboration.md#presence) says.

## 8. Accessibility: everything works by any sense and input

Everything works for everyone, by any sense and any input. A person who can't see colour, hear or tap precisely, or who is made ill by motion, splits the bill too.

Decide by asking whether it can be perceived, operated and understood without sight, colour, a precise touch or motion.

Apply it by:

- **Following [Accessibility](accessibility.md),** for colour, names, status, targets and focus.
- **Making every change instant under reduced motion,** as [Layout and motion](layout-and-motion.md#animation) says.
- **Fixing every axe violation a story reports,** as [Stories](../engineering/stories.md#running-them) says.

## When two principles pull apart

- **Honest interface wins over earned features for any state a person can reach,** as [Feedback and states](feedback-and-states.md#states) says.
- **Calm bounds just in time:** a timely action still arrives as [Layout and motion](layout-and-motion.md#what-may-move) allows.
- **Calm limits how honest interface speaks:** say what affects the person, quietly, where they'll look.
- **Honest interface and one shared table can outweigh calm, in proportion.** A change others cause may move things when that movement is how the person sees it's true, or that the room is live. The more it moves, the more it must matter.

## Changing this document

Where each principle comes from, its sources, and the decisions behind it are in [design-principles.meta.md](design-principles.meta.md). Read it only when changing or questioning a principle here.
