# Layout and motion

What may move on a screen, how it moves, and how a screen fits a narrow phone. Each section applies the [design principles](design-principles.md) it names.

## What may move

Serves [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap), [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it), [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Move or resize content in answer to the person's own input** within 500 ms of it.
- **Change in place what others or the network change routinely,** such as a claim, a total or a name. Keep the layout still for it.
- **Let a change others cause move things only when moving is how it's made visible,** and only as much as it matters to the person.
  - **Allowed:** a brief, contained move in the sticky bar announcing who's here, such as a face arriving in Share.
  - **Not allowed:** reflowing the list the person is reading, or moving a target under their finger.
- **Reserve space for what others' routine changes fill,** such as a count, so it appears without pushing anything.
- **Let new content appear on the person's own action, or when the screen loads.** Never insert it above what the person is reading.

## Animation

Serves [_Calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Animate a change the person caused,** over about 250 to 500 ms.
- **Animate with `transform` and `opacity`,** not with properties that change the layout, such as `height` or `top`.
- **A contained move this document allows may ease its own `width`** when it moves nothing outside its container, such as Share growing within the bar.
- **Make every change instant when the person asks for reduced motion,** through `prefers-reduced-motion`.
- **Let the person pause, stop or hide anything that moves for longer than five seconds** and starts on its own.

## Fitting a narrow phone

Serves [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Fit every screen at 320px wide without scrolling sideways.** [Viewing them](../engineering/stories.md#viewing-them) says which widths to check in Storybook.
- **When something doesn't fit, move content onto its own row first.** Truncate only after that, cutting the least important end, such as a link's tail.
- **Design for any grip, in either hand.** Don't place a control by where a thumb is assumed to reach.

[Accessibility](accessibility.md#targets) owns how big a target must be.

## Across the table

Serves [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Make what another person reads or scans large,** such as a code to scan, in a view of its own the person opens.

## Known exceptions

[#346](https://github.com/DetweilerRyan/split/issues/346) fixes each of these:

- **The offline strip under the bar animates `grid-template-rows`** (`RoomBar.tsx`).
- **The invite card's Hide animates `grid-template-rows`** (`InviteCard.tsx`).

## Changing this document

The reasons for these rules and their sources are in [layout-and-motion.meta.md](layout-and-motion.meta.md). Read it only when changing or questioning a rule here.
