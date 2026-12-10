# Accessibility

How a screen works for a person by any sense and any input. [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) is the principle behind it.

## Colour

- **Never carry meaning by colour alone.** Pair it with text, an icon or a shape, such as a tick beside a green row.

## Names

- **Start a control's accessible name with its visible text,** such as "Pin Kim" for a button showing "Pin".
- **Name a control for what it does.** Keep a status out of its name.
- **Announce a status in a status message,** once, when it changes. Keep the message's region on the page while the status can change.

## Targets

- **Make every target at least 24 by 24 CSS pixels,** and aim for 44 by 44.

## Focus

- **Move focus only on the person's own action,** such as opening or closing a dialog. Never move it when someone else changes the room.

## Checking

- **Let axe check every story,** and fix what it finds as [Stories](../engineering/stories.md#running-them) says.

## Known exceptions

- **The Share button's accessible name carries the room's status today.** [#344](https://github.com/DetweilerRyan/split/issues/344) names it just "Share" and announces the status through a status message. Don't copy the current name's pattern.

## Changing this document

The reasons for these rules, their sources and the decisions behind them are in [accessibility.meta.md](accessibility.meta.md). Read it only when changing or questioning a rule here.
