# Feedback and states

When a screen interrupts a person, which states it shows, and which controls it offers in each. Each section applies the [design principles](design-principles.md) it names.

## Interrupting

Serves [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap).

- **Offer undo after a change, rather than asking to confirm it first.**
- **Offer undo in a snackbar at the bottom of the screen, over the page,** so nothing moves.
- **Show one snackbar at a time.**
- **Keep a snackbar until the person's next action, or until they dismiss it,** not on a timer.
- **Announce a snackbar as a status message,** as [Accessibility](accessibility.md#names) says.
- **Ask to confirm only a change that can't be undone, or one that deletes or ends something for the whole table,** such as ending a room for everyone.
- **Interrupt with a dialog only for a change that needs confirming.** Tell the person about anything else where they'll look, without moving focus.

## States

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Design each of these states for every screen that can reach it:**
  - empty, such as a receipt with no items yet;
  - full, such as a room that turns a phone away;
  - offline;
  - an error.
- **Show a state a person can reach, however rare,** with the least that's still true, and no workaround.
- **Say in an empty state what's missing, and the first step to fill it.**
- **Design the finished state too.** When nothing is left to claim, say so and give the next step, once, briefly, such as "All claimed · adds up to the bill".
- **Count in the unclaimed figure every amount that isn't in anyone's total,** discounts and an unassigned tip included.
- **Mark an amount that can't be read wherever it feeds a total,** each claimer's total included.
- **Mark a converted total as estimated until a bank charge fixes the rate.**
- **When someone else's change alters your total, change the figure in place with a fade.** Show who changed what in your breakdown, such as "Sam joined Pizza", not in a snackbar.
- **Say in the offline state what still works, and when the rest will,** such as that changes will sync when the phone reconnects.
- **Word a full or error state's message** as [Wording](wording.md#messages) says.
- **Show who's in the room, and the result of a change,** as [Sync and collaboration](sync-and-collaboration.md) says.

## Pressing

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show every press at once,** as a tint over the control that doesn't change the layout.
- **Show the press on touch-down, and act on release.** Never act on `pointerdown`.
- **Cancel the tap when the finger moves off the control, or starts a scroll.**

## Controls

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Leave out a control for a feature that isn't built,** including a menu item that would do nothing.
- **Show a control that's unavailable for now, and will work later, disabled,** with a short reason beside it, such as "Needs a connection".
- **Offer "Try again" only when trying again can work.** Leave it out when only something outside the phone can change the result.
- **Give a sheet or a dialog whose changes apply at once a single "Done".** Offer "Cancel" only where nothing has been applied yet.
- **Close a sheet by a swipe, a tap outside or Escape through one path,** which asks before losing typed text.
- **Show one sheet at a time.**

## Known exceptions

- **Deleting an item or removing a person has no undo.** [#346](https://github.com/DetweilerRyan/split/issues/346) adds it.
- **An item's claim chip is disabled with no reason shown before the person has chosen a name** (`ItemRow.tsx`). [#339](https://github.com/DetweilerRyan/split/issues/339) removes that state, since a newcomer then chooses a name before entering.
- **Press styles are barely built:** the app has one `active:` style. [#346](https://github.com/DetweilerRyan/split/issues/346) adds them.
- **The unclaimed figure leaves out an unclaimed discount, and an unreadable item isn't marked in each claimer's total.** [#349](https://github.com/DetweilerRyan/split/issues/349) fixes both.
- **A breakdown doesn't say who changed your total.** [#350](https://github.com/DetweilerRyan/split/issues/350) adds it.
- **No sheet closes by a swipe yet.** [#348](https://github.com/DetweilerRyan/split/issues/348) turns the room's dialogs into bottom sheets that do.

## Changing this document

The reasons for these rules and the decisions behind them are in [feedback-and-states.meta.md](feedback-and-states.meta.md). Read it only when changing or questioning a rule here.
