# Layout and motion

What may move on a screen, how it moves, and how a screen fits a narrow phone. Each section applies the [design principles](design-principles.md) it names.

## What may move

Serves [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout), [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it), [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Move or resize content in answer to the person's own input.**
- **Count a change as the person's own only when it starts within 500 ms of their input.**
- **Change in place what others or the network change routinely,** such as a claim, a total or a name.
- **Prefer showing a change others cause without moving things,** unless moving is how it's made visible.
- **Match how much it moves to how much it matters to the person:**
  - **Allowed:** a contained move in a sticky bar announcing who's here, such as a new face arriving.
  - **Allowed:** closing the gap a removal leaves in a list.
  - **Avoid:** otherwise reflowing the list the person is reading.
  - **Never:** moving a control the person is pressing, [an invariant](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).
- **Otherwise, fade in place what others add or remove,** rather than sliding it in or out.
- **Outside a move allowed above, avoid letting an addition that needs space push content that's on screen.**
- **Close the gap another person's removal leaves in a list as the removed row fades out,** sliding what follows into it.
  - Wrong: leaving the row's space empty until the person scrolls or taps elsewhere.
- **Hold back a change to what a list holds while the person touches or scrolls the page, or a sheet covers it.**
  - Wrong: holding back a new total in a row, which moves nothing.
- **Show such a change once the touch or scroll has ended and the sheet has gone.**
- **Reserve space for what others' routine changes fill,** such as a count, so it appears without pushing anything.
- **Let a new action or control appear as [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it) says.**
- **Avoid inserting what others or the network add above what the person is reading.**
- **When such an insertion can't be avoided, mark it without sliding it in.**
- **Let the person's own input, such as Undo, put content there.**
- **When moving what the person reads can't be helped, keep their place on screen,** such as by anchoring the scroll.

## Animation

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from), [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Avoid an appearance or a disappearance without a transition from or to where it comes from.**
  - **A dialog or a menu grows from the control that opened it.**
  - **A sheet enters from its edge.**
- **When a button or Escape opens or closes a scroll-snapped sheet, scroll it to open or closed.** Scroll smoothly, at the browser's timing, or instantly under reduced motion.
- **Fade out a removed thing that has nowhere to go.**
- **Slide what follows into its gap,** where [What may move](#what-may-move) allows it.
- **Crossfade a value that changes in place.**
- **Keep every changing number's width steady with tabular figures.**
- **Move things with a spatial spring,** where [What may move](#what-may-move) allows it.
- **Fade and change colour with an effects spring.**
- **Keep motion functional, saving a more noticeable entrance for a person's first arrival in this room,** such as their face on the others' phones.
- **Let that entrance travel farther or scale from smaller, still with the standard springs.**
- **Use the standard springs below, Material 3's values, with no visible bounce:**

  | Speed   | Use it for         | Spatial: damping, stiffness | Effects: damping, stiffness |
  | :------ | :----------------- | :-------------------------- | :-------------------------- |
  | Fast    | A control          | 0.9, 1400                   | 1, 3800                     |
  | Default | Part of the screen | 0.9, 700                    | 1, 1600                     |
  | Slow    | The whole screen   | 0.9, 300                    | 1, 800                      |

- **Give a flick a damping of 0.8 at the stiffness of its size's row in the table above,** when scrolling doesn't drive it.
- **Keep the table's damping for every other movement the app animates.**
- **Move a sheet taller than half the screen at the slow speed,** the whole screen's, when scrolling doesn't drive it.
- **Check that the spring you choose settles within 1% in under about 400 ms.**
- **Let a drag, a swipe, a scroll or Escape redirect the motion from where it is.**
- **Keep movement off a control tapped many times,** such as a claim. Its colour still fades like any other.
- **Show the press on such a control instead,** as [Feedback and states](feedback-and-states.md#pressing) says.
- **Avoid animating anything in when the screen first loads.**
- **Count entering the room after choosing a name as the screen loading.**
- **Animate what changes in a list from the moment it shows,** even as the phone opens the room. Who joined since its saved copy is one.
  - Wrong: showing the names that come with the room's first answer at once, as the screen loading.
- **Change the layout once, then animate the change without reflowing as it plays.**
- **Let a contained move this document allows change its own size as it plays.**
- **Let such a move shift a sticky bar's other controls within that bar.**
- **Avoid letting such a move shift anything outside the bar.**
- **With reduced motion, make the movement the app adds instant.**
  - A scroll-snapped sheet's own scroll still follows the finger.
- **With reduced motion, play fades and colour changes with the fast effects spring,** 150 ms at most.
- **Write motion in code as [React](../engineering/react.md#motion) says.**
- **Let the person pause, stop or hide anything that moves for longer than five seconds** and starts on its own.

## When a control takes a tap

Serves [_Calm_'s invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout), [_Continuity_'s invariants](design-principles.md#9-continuity-every-change-shows-where-it-came-from) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Let a control take a tap only once it has stayed where it is for 500 ms** after it appeared or moved. This holds whatever caused it, the person's own tap included.
  - Wrong: a shorter wait for a sheet the person opened themselves.
- **Count a control as moved once it has moved 10 px or more.** A control changed in place takes a tap at once.
- **Count a tap on a sheet's backdrop as a tap on a control,** so a second tap on an opener can't close the sheet it just opened.
- **Let a control the person's own scroll moved take a tap as soon as the scroll stops.**
  - Wrong: holding a row for 500 ms because the person scrolled it under their finger.
- **Let a tap while the person's own scroll goes on stop the scroll, and act on nothing.**
- **Hold every control while a view transition plays.** What it moved waits 500 ms from its end.
  - Wrong: holding only the rows a view transition moves while it plays.
- **Let nothing a closing sheet still covers take a tap.**
- **Make everything a closing sheet uncovers wait 500 ms from when it's uncovered,** whether or not it changed while the sheet was up.
  - Wrong: letting an item a closing sheet uncovers take a tap at once, because nothing changed under the sheet.
- **Act at once on a drag, a swipe, a scroll and Escape,** even on something still moving, as [_Continuity_'s invariant](design-principles.md#9-continuity-every-change-shows-where-it-came-from) says.
- **Act at once on the keyboard and a screen reader.**
- **Ignore a held key's repeats on a control focus moved to while the key was down.**
- **Show nothing while a control waits.** [Feedback and states](feedback-and-states.md#pressing) says what an ignored tap shows.
- **Keep the 500 ms with reduced motion,** counted from when the control appears.
- **Build it with the app's tap guard,** as [its readme](../../src/components/ui/tapGuard.readme.md) says, not with timing of a component's own.

## Gestures

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from), [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Prefer building a drag on the page's own scrolling,** such as a sheet that scrolls away with scroll snap.
- **Track the finger one to one** from where it touched.
- **Show the result continuously while the finger drags.**
- **Make every gesture a shortcut for a visible control,** not the only way.
- **Start a released drag's spring at the finger's velocity** when scrolling doesn't drive the drag.
- **Leave a scroll-driven swipe to the browser's own momentum.**

## Fitting a narrow phone

Serves [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Treat 320px as the narrowest phone to fit.** [Viewing them](../engineering/stories.md#viewing-them) says which widths to check in Storybook.
- **When something doesn't fit, move content onto its own row first.**
- **Truncate only after that,** cutting the least important end, such as the middle of a long file name.
- **Design for any grip, in either hand.**
- **Avoid placing a control by where a thumb is assumed to reach.**

[Accessibility](accessibility.md#targets) owns how big a target must be.

## Across the table

Serves [_Any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

- **Show what another person reads or scans in a view of its own the person opens,** such as a code to scan.
- **Make it as wide as the screen allows.**

## Changing this document

The reasons for these rules and their sources are in [layout-and-motion.meta.md](layout-and-motion.meta.md). Read it only when changing or questioning a rule here.
