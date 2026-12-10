# Feedback and states

When a screen interrupts a person, which states it shows, and which controls it offers in each. Each section applies the [design principles](design-principles.md) it names.

## Interrupting

Serves [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).

- **Offer undo in a snackbar at the bottom of the screen, over the page.**
- **While a dialog or sheet is open, show the snackbar at the bottom of its layer,** in front of it.
- **Show one snackbar or toast at a time.**
- **Keep an undo snackbar until the person's next tap or keypress anywhere but Undo,** not on a timer.
- **Don't count moving focus as that next action,** whether by Tab, Shift+Tab or a screen reader's navigation.
- **Avoid replacing an undo snackbar before that next action.**
- **Make Undo reachable by keyboard and screen reader** as [Accessibility](accessibility.md#focus) says.
- **You may let a status toast, such as "Table plan copied.", time out.**
- **Announce a snackbar or toast as a status message,** as [Accessibility](accessibility.md#names) says.
- **Ask to confirm rarely.** The common cases are a change that:
  - ends the room;
  - deletes something else undo can't restore;
  - discards typed text that would take long to enter again.
- **Avoid opening a dialog the person didn't ask for, except to confirm a change.**
- **Treat the joining screen and a room-full screen as screens, not interruptions.**

## States

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Design each of these states for every screen that can reach it:**
  - empty, such as a receipt with no items yet;
  - full, such as a room that turns a phone away;
  - offline;
  - an error.
- **Say in an empty state what's missing, and the first step to fill it.**
- **Design the finished state too.**
- **Give the next step once.**
- **Show the money's states,** unclaimed, can't read and estimated, as [Money](money.md#states) says.
- **Show what changed in the person's breakdown, not in a snackbar.**
- **Fade the changed figure** as [Layout and motion](layout-and-motion.md#animation) says.
- **Say in the offline state what still works, and when the rest will,** such as "You can keep claiming. It'll sync when you're back online."
- **Word a full or error state's message** as [Wording](wording.md#messages) says.
- **Show who's in the room** as [Sync and collaboration](sync-and-collaboration.md#presence) says.

## Pressing

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from), [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Calm_'s invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).

- **Start showing every press on touch-down,** as a tint over the control that fades in with the fast effects spring.
- **Draw the tint over the control, without changing the layout.**
- **Act on release, never on `pointerdown`,** [an invariant](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).
- **Cancel the tap when the finger moves off the control, or starts a scroll.**

## Controls

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs).

- **Leave out a control for a feature that isn't built,** including a menu item that would do nothing.
- **Show a control that's unavailable for now, and will work later, disabled,** with the reason beside it, such as "Needs a connection".
- **Offer "Try again" only when trying again can work.**
- **Leave it out when retrying now can't change the result,** such as a limit only someone else can lift.
- **Offer "Cancel" only where nothing has been applied yet.**
- **Give every sheet or dialog a visible close that fits what it applies:**
  - a single "Done" when its changes apply at once;
  - "Save" and "Cancel" when they apply only on Save;
  - a close button when there's nothing to apply.
- **Close a sheet by a swipe, a tap outside or Escape through one path.**
- **Confirm on that path before discarding typed text,** as [Interrupting](#interrupting) says. [React](../engineering/react.md#layout) says how it's built.
- **Show one sheet at a time.**

## Known exceptions

- **Deleting an item or removing a person has no undo.** [#346](https://github.com/DetweilerRyan/split/issues/346) adds it.
- **The item's claim button is disabled, with no reason shown, while the room has no people yet** (`ItemRow.tsx`). [#339](https://github.com/DetweilerRyan/split/issues/339) removes that state.
- **Press styles are barely built:** the app has one `active:` style. [#346](https://github.com/DetweilerRyan/split/issues/346) adds them.
- **A breakdown doesn't show what changed your total.** [#350](https://github.com/DetweilerRyan/split/issues/350) adds it. Its design decides the breakdown's form, and how a person learns their total changed.
- **No sheet closes by a swipe yet.** [#348](https://github.com/DetweilerRyan/split/issues/348) turns the room's dialogs into bottom sheets that do.

## Changing this document

The reasons for these rules and the decisions behind them are in [feedback-and-states.meta.md](feedback-and-states.meta.md). Read it only when changing or questioning a rule here.
