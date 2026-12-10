# Layout and motion: reasons and sources

Why [Layout and motion](layout-and-motion.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules come from the owner's decisions of 2026-12-10, recorded in [the principles' sidecar](design-principles.meta.md#the-document). They serve [_calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap) and [_any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

## What may move

- **The 500 ms window** is web.dev's: a layout shift within 500 ms of the user's input doesn't count towards [Cumulative Layout Shift](https://web.dev/articles/cls), since the user expects it.
- **Keeping the layout still for others' changes** follows W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/), that content doesn't move unexpectedly. The case was the invite card, which the owner made static on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591351925) after research on shifts the user doesn't cause.
- **Reserving space** is web.dev's own remedy for layout shift.

## Animation

- **About 250 to 500 ms** is the session's range for a change the person caused: long enough to follow, and within the 500 ms window. **(opinion)**
- **`transform` and `opacity`** animate without moving the layout, so they cause no layout shift. **(opinion)**, from the session's knowledge of how browsers render, not a page read.
- **Reduced motion** is WCAG 2.3.3, [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html). Making every change instant, rather than shorter, is the session's call. **(house choice)**
- **Pause, stop or hide after five seconds** is WCAG 2.2.2, [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).

## Fitting a narrow phone

- **320px** is WCAG 1.4.10, [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). The widths a story is checked at belong to [Stories](../engineering/stories.md#viewing-them), so they're linked, not repeated.
- **Move first, then truncate the least important end** generalises the invite card at 320px. Its link moved onto its own row ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592457601)), then the owner accepted cutting its tail ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592629149)).
- **Any grip, either hand,** not a thumb zone, as [the principles' sidecar](design-principles.meta.md#5-any-phone-across-the-table) says.
- **Target sizes live in [Accessibility](accessibility.md#targets),** so they have one owner.

## Across the table

- **A large view of its own for what another person reads or scans** generalises the share dialog's large QR code. The owner chose it because the invite card's code is too small to scan across a table ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)).
- **It moved here from _any phone, across the table_** in review on 2026-12-10, since it's a rule, and the principle now links to it.

## Known exceptions

- **The three animations listed are the owner's known gaps,** recorded on 2026-12-10, and [#346](https://github.com/DetweilerRyan/split/issues/346) fixes them. Each animates a layout property, not `transform` or `opacity`.
