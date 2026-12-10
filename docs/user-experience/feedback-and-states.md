# Feedback and states

When a screen interrupts a person, which states it shows, and which controls it offers in each. Each section applies the [design principles](design-principles.md) it names.

## Interrupting

Serves [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap).

- **Offer undo after a change, rather than asking to confirm it first.**
- **Offer undo in a snackbar at the bottom of the screen, over the page.**
- **While a dialog is open, show the snackbar at the bottom of the dialog's layer,** above the dialog.
- **Show one snackbar or toast at a time.**
- **Keep an undo snackbar until the person's next tap or keypress anywhere but Undo,** not on a timer.
- **Don't count moving focus as that next action,** whether by Tab, Shift+Tab or a screen reader's navigation.
- **When it goes, let any new snackbar or toast take its place.**
- **Hold a toast the person didn't cause until the undo goes.**
- **Treat a late result of the person's own action, arriving on its own, as not caused by them,** such as "Rate unavailable offline" after a currency change.
- **Make Undo reachable by keyboard and screen reader** as [Accessibility](accessibility.md#focus) says.
- **You may let a status toast, such as "Table plan copied.", time out.**
- **Announce a snackbar or toast as a status message,** as [Accessibility](accessibility.md#names) says.
- **Ask to confirm only a change that ends the room, or deletes what undo can't restore.**
- **Offer undo, not a confirmation, for deleting an item or removing a person.**
- **Open a dialog the person didn't ask for only to confirm a change.**
- **Tell the person about anything else where they'll look.**

## States

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Design each of these states for every screen that can reach it:**
  - empty, such as a receipt with no items yet;
  - full, such as a room that turns a phone away;
  - offline;
  - an error.
- **Show a state a person can reach, however rare,** with the least that's still true, and no workaround.
- **Say in an empty state what's missing, and the first step to fill it.**
- **Design the finished state too.**
- **Show "All claimed" only when the unclaimed figure is zero,** an unassigned tip included.
- **Show it with the reconciliation line, not instead of it,** as [Money](money.md#adding-up) says.
- **Give the next step once.**
- **Show the money's states,** unclaimed, can't read and estimated, as [Money](money.md#states) says.
- **Show what changed in your breakdown, not in a snackbar,** such as "Pizza now split with Sam".
- **Keep a "what changed" line until the person closes their breakdown after seeing it, or the room reloads.**
- **Fade the changed figure** as [Layout and motion](layout-and-motion.md#animation) says.
- **Say in the offline state what still works, and when the rest will,** such as that changes will sync when the phone reconnects.
- **Word a full or error state's message** as [Wording](wording.md#messages) says.
- **Show who's in the room, and the result of a change,** as [Sync and collaboration](sync-and-collaboration.md) says.

## Pressing

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show every press at once,** as a tint over the control that doesn't change the layout.
- **Show the press on touch-down.**
- **Act on release, never on `pointerdown`.**
- **Cancel the tap when the finger moves off the control, or starts a scroll.**

## Controls

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Leave out a control for a feature that isn't built,** including a menu item that would do nothing.
- **Show a control that's unavailable for now, and will work later, disabled,** with the reason beside it, such as "Needs a connection".
- **Offer "Try again" only when trying again can work.** Leave it out when only something outside the phone can change the result.
- **Give a sheet or a dialog whose changes apply at once a single "Done".**
- **Offer "Cancel" only where nothing has been applied yet.**
- **Close a sheet by a swipe, a tap outside or Escape through one path.**
- **Ask on that path before losing typed text.**
- **Show one sheet at a time.**

## Known exceptions

- **Deleting an item or removing a person has no undo.** [#346](https://github.com/DetweilerRyan/split/issues/346) adds it.
- **The item's claim button is disabled, with no reason shown, while the room has no people yet** (`ItemRow.tsx`). [#339](https://github.com/DetweilerRyan/split/issues/339) removes that state, since a newcomer will then name themselves before entering.
- **Press styles are barely built:** the app has one `active:` style. [#346](https://github.com/DetweilerRyan/split/issues/346) adds them.
- **A breakdown doesn't show what changed your total.** [#350](https://github.com/DetweilerRyan/split/issues/350) adds it. Its design decides the breakdown's form, and how a person learns their total changed.
- **No sheet closes by a swipe yet.** [#348](https://github.com/DetweilerRyan/split/issues/348) turns the room's dialogs into bottom sheets that do.

## Changing this document

The reasons for these rules and the decisions behind them are in [feedback-and-states.meta.md](feedback-and-states.meta.md). Read it only when changing or questioning a rule here.
