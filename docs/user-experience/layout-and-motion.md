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
  - **Avoid:** reflowing the list the person is reading.
  - **Never:** moving a control the person is pressing, [an invariant](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).
- **Otherwise, fade in place what others add or remove,** rather than sliding it in or out.
- **Outside a move allowed above, avoid letting an addition that needs space push content that's on screen.**
- **Prefer closing the gap another person's removal leaves while no part of it is on screen.**
- **Reserve space for what others' routine changes fill,** such as a count, so it appears without pushing anything.
- **Let a new action or control appear as [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it) says.**
- **Avoid inserting what others or the network add above what the person is reading.**
- **Let the person's own input, such as Undo, put content there.**
- **Mark such an insertion without sliding it in.**
- **When moving what the person is reading can't be helped, keep their place still on screen,** such as by anchoring the scroll position to it.

## Animation

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from), [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Avoid an appearance or a disappearance without a transition from or to where it comes from.**
  - **A dialog or a menu grows from the control that opened it.**
  - **A sheet enters from its edge.**
- **Crossfade a value that changes in place.**
- **Keep every changing number's width steady with tabular figures.**
- **Move things with a spatial spring only for the person's own input,** or for a move [What may move](#what-may-move) allows.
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
- **Keep a damping of 0.9 for every other movement.**
- **Move a sheet taller than half the screen at the slow speed,** the whole screen's.
- **Check that the spring you choose settles within 1% in under about 400 ms.**
- **Let a new tap redirect the motion from where it is.**
- **Keep movement off a control tapped many times,** such as a claim. Its colour still fades like any other.
- **Show the press on such a control instead,** as [Feedback and states](feedback-and-states.md#pressing) says.
- **Avoid animating anything in when the screen first loads.**
- **Count entering the room after choosing a name as the screen loading.**
- **Count what arrives while this phone is opening the room as the screen loading.**
- **Animate with `transform` and `opacity`,** not with properties that change the layout, such as `height` or `top`.
- **A contained move this document allows may ease its own `width`.**
- **Let such a move shift the bar's other controls within the bar.**
- **Never shift a control the person is pressing,** [an invariant](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).
- **Avoid shifting anything outside the bar.**
- **With reduced motion, make the movement the app adds instant.**
  - A scroll-snapped sheet's own scroll still follows the finger.
- **With reduced motion, play fades and colour changes with the fast effects spring,** 150 ms at most.
- **Write motion in code as [React](../engineering/react.md#motion) says.**
- **Let the person pause, stop or hide anything that moves for longer than five seconds** and starts on its own.

## Gestures

Serves [_Continuity_](design-principles.md#9-continuity-every-change-shows-where-it-came-from), [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it) and [_Accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input).

- **Build a drag on the page's own scrolling,** such as a sheet that scrolls away with scroll snap.
- **Prefer scrolling to pointer-tracking code,** and write that code for what scrolling can't do.
- **Track the finger one to one** from where it touched.
- **Show the result continuously while the finger drags.**
- **Make every gesture a shortcut for a visible control,** never the only way.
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

## Known exceptions

[#346](https://github.com/DetweilerRyan/split/issues/346) fixes each of these:

- **How an addition that needs space waits, or where it lands, is still open.**
- **The offline strip under the bar animates `grid-template-rows`** (`RoomBar.tsx`).
- **The invite card's Hide animates `grid-template-rows`** (`InviteCard.tsx`).
- **Today's motion uses CSS keyword and Tailwind default easings, and durations up to 450 ms,** rather than the springs above.
- **The unclaimed progress bar uses `transition-all`, with no reduced-motion override** (`UnclaimedBanner.tsx`).
- **The +N bubble in Share pops to 125% when its number changes** (`--animate-pop` in `app/index.css`), a visible bounce.
- **The ⋮ menu opens with no entrance transition** (`MoreMenu.tsx`), rather than growing from its button.
- **Reduced motion removes fades entirely,** rather than playing them with the fast effects spring (`motion-reduce:transition-none` in `RoomBackground.tsx`, `ShareButton.tsx`, `InviteCard.tsx` and `RoomBar.tsx`).
- **The toast has no entrance or exit transition** (`Toast.tsx`).
- **Item rows and claim chips appear and vanish instantly** (`ItemRow.tsx`).
- **A filtered list drops a row at once when someone else's change takes it out of the filter** (`ItemList.tsx`).
- **The +N bubble pops when it first mounts,** not only when its number changes (`ShareButton.tsx`).

The room's dialogs open with no entrance transition either (`ModalDialog.tsx`). [#348](https://github.com/DetweilerRyan/split/issues/348) turns them into bottom sheets.

## Changing this document

The reasons for these rules and their sources are in [layout-and-motion.meta.md](layout-and-motion.meta.md). Read it only when changing or questioning a rule here.
