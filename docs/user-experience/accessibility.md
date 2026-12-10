# Accessibility

How a screen works for a person by any sense and any input. Each section applies the [design principles](design-principles.md) it names.

## Colour

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Never carry meaning by colour alone.** Pair it with text, an icon or a shape, such as a tick beside a green row.

## Names

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Start a control's accessible name with its visible text,** such as "Pin Kim" for a button showing "Pin".
- **Name a control for what it does.** Keep a status out of its name.
- **Announce a status in a status message,** once, when it changes.
- **Keep the message's region on the page while the status can change.**

## Targets

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Make every control's target at least 44 by 44 CSS pixels.**
- **Extend a control that looks smaller with padding,** without overlapping a neighbour's target.

## Motion

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from).

- **Never carry meaning by motion alone.** Pair it with text, an icon or a lasting change of state.

## Vibration

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Don't use vibration.**

## Focus

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap).

- **Move focus only on the person's own action,** such as opening or closing a dialog, or when the focused control is deleted.
- **When anyone deletes the focused control, move focus to the same control in the next row.**
  - **If it was the last row,** move focus to the same control in the previous row.
  - **If the list is now empty,** move focus to the list's heading.
- **Never move focus for any other change someone else makes.**
- **Put an undo snackbar's Undo next in tab order after wherever focus is when it appears.** That includes where a deletion just moved focus.
- **Leave focus where it is when the snackbar appears.**
- **After Undo, move focus to the same control in the restored row.**

## Checking

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Let axe check every story,** and fix what it finds as [Stories](../engineering/stories.md#running-them) says.

## Known exceptions

- **The Share button's accessible name carries the room's status today.** [#344](https://github.com/DetweilerRyan/split/issues/344) names it just "Share" and announces the status through a status message. Don't copy the current name's pattern.

- **The room bar's controls are 40 pixels tall** (`min-h-10` in `RoomBar.tsx`, `h-10` in `ShareButton.tsx` and `size-10` in `MoreMenu.tsx`). [#346](https://github.com/DetweilerRyan/split/issues/346) enlarges them.

- **These controls are also under 44 pixels,** and [#346](https://github.com/DetweilerRyan/split/issues/346) enlarges them too:
  - the claim chips (`ItemRow.tsx`);
  - the filter chips (`UnclaimedBanner.tsx`);
  - the invite card's Hide button, 32 pixels (`InviteCard.tsx`);
  - the "Phone, website and directions" link, 32 pixels (`ReceiptHeading.tsx`);
  - the `button-primary` and `button-secondary` buttons, about 32 pixels (`app/index.css`);
  - the identity dialog's name and Remove buttons, about 28 and 30 pixels (`IdentityModal.tsx`);
  - the dialogs' close buttons, about 34 pixels (`IdentityModal.tsx`, `ShareModal.tsx`, `RestaurantModal.tsx`);
  - the `input` utility's fields, about 38 pixels (`app/index.css`);
  - the item's claim button, about 20 pixels tall for a one-line item (`ItemRow.tsx`).

- **The claim chips show who has claimed an item by colour alone** (`ItemRow.tsx`). [#346](https://github.com/DetweilerRyan/split/issues/346) adds a second cue.

- **Share's ring shows the connection's status by colour alone,** amber or green (`whoIsHereDisplay.ts`, `ShareButton.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) adds a second cue.

## Changing this document

The reasons for these rules, their sources and the decisions behind them are in [accessibility.meta.md](accessibility.meta.md). Read it only when changing or questioning a rule here.
