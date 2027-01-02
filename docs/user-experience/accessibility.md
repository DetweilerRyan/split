# Accessibility

How a screen works for a person by any sense and any input. Each section applies the [design principles](design-principles.md) it names.

## Colour

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [its invariants](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Pair colour that carries meaning with text, an icon or a shape,** such as a tick beside a green row.

## Names

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Start a control's accessible name with its visible text,** such as "Pin Kim" for a button showing "Pin".
- **Name a control for what it does.**
- **Keep a status out of a control's name.**
- **Announce a status in a status message,** once, when it changes.
- **Keep the message's region on the page while the status can change.**

## Targets

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Make every control's target at least 44 by 44 CSS pixels.**
- **Extend a control that looks smaller with padding,** without overlapping a neighbour's target.

## Motion

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input), [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from) and [_Accessibility_'s invariants](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Pair motion that carries meaning with text, an icon or a lasting change of state.**

## Vibration

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Avoid vibration.**

## Focus

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) and [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).

- **Move focus on the person's own action,** such as opening or closing a dialog.
- **When a screen opens, move focus to its heading.**
- **When a dialog or sheet opens, move focus into it.**
- **When a dialog or sheet closes, return focus to what opened it.**
- **When the focused control goes away, move focus to something sensible nearby,** not to the page.
- **Avoid moving focus for a change someone else or the network makes,** unless it takes away what has focus.
- **When someone else's change to a list takes away what has focus, choose where focus goes for that screen.** No one answer fits every list.
  - **Move it to the next row where landing there does no harm,** as in a table the person is filling in.
  - **Move it to the list's heading where one press on the next row would do the wrong thing.**
    - Wrong: moving it to the next coat in a cloakroom's list, where Enter hands that coat over.
  - **Choose for the empty list too,** both as its last row goes and as its first one comes.
    - Right: a cloakroom's list moves focus to the words saying no coats are left, then to the heading as a coat comes in.
    - Right: a table the person is filling in moves focus to its Add button.
    - Wrong: moving focus to the words of every empty list, because one screen does.
- **Make an undo snackbar's Undo reachable by keyboard and screen reader** without moving focus to it.

## Checking

Serves [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Let axe check every story a change could affect,** and fix what it finds as [Stories](../engineering/stories.md#running-them) says.

## Changing this document

The reasons for these rules, their sources and the decisions behind them are in [accessibility.meta.md](accessibility.meta.md). Read it only when changing or questioning a rule here.
