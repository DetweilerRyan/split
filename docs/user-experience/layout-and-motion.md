# Layout and motion

What may move on a screen, how it moves, and how a screen fits a narrow phone. [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap) and [_any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite) are the principles behind it.

## What may move

- **Move or resize content only in answer to the person's own input,** within 500 ms of it.
- **Keep the layout still when anything else changes the room,** such as another person, or the network. Change the values in place.
- **Reserve space for what others' changes fill,** such as a face or a count, so it appears without pushing anything.
- **Let new content appear on the person's own action, or when the screen loads.** Never insert it above what the person is reading.

## Animation

- **Animate a change the person caused,** over about 250 to 500 ms.
- **Animate with `transform` and `opacity`,** not with properties that change the layout, such as `height` or `top`.
- **Make every change instant when the person asks for reduced motion,** through `prefers-reduced-motion`.
- **Let the person pause, stop or hide anything that moves for longer than five seconds** and starts on its own.

## Fitting a narrow phone

- **Fit every screen at 320px wide without scrolling sideways.** [Viewing them](../engineering/stories.md#viewing-them) says which widths to check in Storybook.
- **When something doesn't fit, move content onto its own row first.** Truncate only after that, cutting the least important end, such as a link's tail.
- **Design for any grip, in either hand.** Don't place a control by where a thumb is assumed to reach.

[Accessibility](accessibility.md#targets) owns how big a target must be.

## Across the table

- **Make what another person reads or scans large,** such as a code to scan, in a view of its own the person opens.

## Known exceptions

[#346](https://github.com/DetweilerRyan/split/issues/346) fixes each of these:

- **The offline strip under the bar animates `grid-template-rows`** (`RoomBar.tsx`).
- **Share's faces animate `width`** (`ShareButton.tsx`).
- **The invite card's Hide animates `grid-template-rows`** (`InviteCard.tsx`).

## Changing this document

The reasons for these rules and their sources are in [layout-and-motion.meta.md](layout-and-motion.meta.md). Read it only when changing or questioning a rule here.
