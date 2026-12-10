# Layout and motion: reasons and sources

Why [Layout and motion](layout-and-motion.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**.

The rules come from the owner's decisions of 2026-12-10, recorded in [the principles' sidecar](design-principles.meta.md#the-document). Each section names the principles it serves: _calm_, _just in time_, _honest interface_, _one shared table_, _continuity_ and _any phone, across the table_.

## What may move

- **The 500 ms window** is web.dev's: a layout shift within 500 ms of the user's input doesn't count towards [Cumulative Layout Shift](https://web.dev/articles/cls), since the user expects it. **(evidence)**
- **Keeping the layout still for others' changes** follows W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/), that content doesn't move unexpectedly. The case was the invite card, which the owner made static on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591351925) after research on shifts the user doesn't cause. **(evidence)**
- **Reserving space** is web.dev's own remedy for layout shift. **(evidence)**
- **What others add or remove fades in place, and a removal's gap closes only out of view.** The coordinating session's call in the first review of #353, on 2026-12-10, so a change others cause never reflows what the person is reading. **(house choice)**
- **A row someone else's change takes out of the person's filter stays in place, marked,** until the person changes the filter or reloads, so the list they're reading doesn't reflow. The coordinating session's call in the third review of #353, on 2026-12-10. `ItemList.tsx` filters on every render today, so the row goes at once: the known exception. **(house choice)**
- **A row another person's change brings into the filter fades in place below or out of view, and waits above what the person is reading,** until they change the filter or reload. The coordinating session's call in the fourth review of #353, on 2026-12-10. **(house choice)**
- **Controls that come with what others add to the room fade in place,** a carve-out from "a new action or control appears only on the person's own action", put into the rule in the third review of #353, on 2026-12-10. The rule now links up to _just in time_ rather than repeating it. **(house choice)**
- **"Brief" was dropped from the allowed move** in the third review of #353, on 2026-12-10, since the springs set how long it takes.
- **"Out of view" means no part of it is on screen,** the coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Only a new action or control waits for the person's own action or a load.** What others add to the room isn't covered by that rule; it fades in place. The coordinating session's call in the second review of #353, on 2026-12-10, which scoped "new content" down. **(house choice)**
- **The duplicate rule "Show others' routine changes with a fade or a colour change only"** was removed in the second review of #353, on 2026-12-10, since "change in place" and "fade in place" already say it.

## Animation

- **The section serves _continuity_,** the owner's ninth principle of 2026-12-10, as [the principles' sidecar](design-principles.meta.md#9-continuity) records.
- **Springs, spatial for movement and effects for fades and colour,** are Material 3's, with the damping and stiffness values from Google's [Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md): "Spatial springs are used for animations that move something on screen", and "Effects springs are used to animate properties such as color or opacity". **(evidence)**
- **"Standard" is this repository's name for the springs.** Motion.md names them only by speed and kind, such as `motionSpringFastSpatial`, and uses neither "standard" nor "expressive" for them. **(house choice)**
- **No visible bounce** is the owner's choice: damping 0.9 overshoots too little to see. Material 3's bouncier expressive motion isn't used; that it exists is the session's knowledge of Material, not from Motion.md. **(house choice)**
- **Under about 400 ms** is Material 1's: "Transitions that exceed 400ms may feel too slow" ([duration and easing](https://m1.material.io/motion/duration-easing.html)). **(evidence)** It replaced the first draft's 250 to 500 ms.
- **"Within 1%"** gives the 400 ms check a tolerance, since a spring only approaches rest. The first review of #353, on 2026-12-10 added it, with the same tolerance for React's duration tokens. **(house choice)**
- **It checks the chosen spring, rather than setting a duration,** since a spring's stiffness and damping decide how long it takes. Material 1's "Elements entering the screen occur over 225ms", and its faster exits, were dropped in the post-merge review of #345 on 2026-12-10: a fixed duration contradicted the springs. **(house choice)**
- **Sizing motion by distance** follows the same page: "Use longer durations when objects need to travel large distances". **(evidence)** Mapping fast, default and slow to a control, part of the screen and the whole screen is the coordinating session's. **(house choice)**
- **Growing from the opening control, and entering from an edge,** follow Material 1's [material motion](https://m1.material.io/motion/material-motion.html) and Apple's [motion guidelines](https://developer.apple.com/design/human-interface-guidelines/motion). **(evidence)**
- **Never blocking a tap, and redirecting from where the motion is,** follow Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/), on interruptible motion. **(evidence)**
- **Crossfading a value, not counting through untrue numbers,** follows _honest interface_: an intermediate number was never the amount. Tabular figures keep the width, so nothing beside it moves. **(house choice)**
- **No motion on a control tapped many times, and nothing animating in on load,** are the coordinating session's rules, so motion marks a change rather than decorating. **(opinion)**
- **`transform` and `opacity`** animate without moving the layout, so they cause no layout shift. **(opinion)**, from the session's knowledge of how browsers render, not a page read.
- **Reduced motion** is WCAG 2.3.3, [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), which concerns motion, not changes of opacity or colour. **(evidence)** So the owner's decision keeps fades of 150 ms or less and makes movement instant. The 150 ms limit is the owner's. **(house choice)**
- **Playing fades with the fast effects spring** is the post-merge review's wording of 2026-12-10, so reduced motion names a spring like every other rule. The same review stated the rule once, here, and left [React](../engineering/react.md#motion) only how it's coded. **(house choice)**
- **A claim's on and off colours change at once, with no fade,** since it's tapped many times and shows the press instead. The coordinating session's call in the fourth review of #353, on 2026-12-10, which made the effects-spring rule and the many-taps rule agree. **(house choice)**
- **Entering the room after choosing a name counts as the screen loading,** so nothing animates in then either. The coordinating session's call in the third review of #353, on 2026-12-10. **(house choice)**
- **Pause, stop or hide after five seconds** is WCAG 2.2.2, [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html). **(evidence)**

- **How motion is written in code** belongs to [React](../engineering/react.md#motion), since it's code. Chrome's [`linear()` article](https://developer.chrome.com/docs/css-ui/css-linear-easing-function) shows how a spring becomes a CSS curve. **(evidence)**
- **The new known exceptions,** today's easings, `transition-all` on the progress bar, and the +N bubble's pop, are #346's, widened by the coordinating session.
- **Today's easings are CSS keywords and Tailwind's defaults,** checked on 2026-12-10: `app/index.css`'s animations use `ease-out` and `ease-in`, and the `transition-*` classes use Tailwind's default curve.

- **About 0.8 for a flick** is the owner's decision of 2026-12-10, so a flick overshoots slightly. Apple's Music uses 80% damping for swipe-to-dismiss, as [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/) says: "if a gesture has momentum, and there isn't any overshoot, it can often feel broken or unsatisfying to have the motion follow that gesture". **(evidence)** for what Apple's Music does; how it feels is Apple's judgment.
- **A flick uses the fast speed's stiffness, 1400,** the coordinating session's call in the second review of #353, on 2026-12-10, since a flicked control is small and quick. **(house choice)**
- **Functional motion by default, and a more noticeable entrance only once per person or room,** follows IBM Carbon's split of [productive and expressive motion](https://carbondesignsystem.com/elements/motion/overview/): "Reserve expressive motion for occasional, important moments". **(evidence)** "Once per person or room" narrows Carbon's "occasional". **(house choice)** Applying it to a face arriving in Share is the coordinating session's. **(house choice)**
- **The rule doesn't use Carbon's word "expressive",** since the same section says Material's expressive motion isn't used. The post-merge review renamed it on 2026-12-10, and kept the standard springs for the entrance. **(house choice)**

## Gestures

- **Following the finger one to one, carrying its velocity into the spring, and interrupting from where the motion is** are from Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/). **(evidence)**
- **The `linear()` tokens for any motion that doesn't start from a drag** replaced "only for motion a tap starts" in the post-merge review of 2026-12-10. The old wording left no curve for motion others cause, such as a fade. The rule is about code, so the first review of #353, on 2026-12-10 left it only in [React](../engineering/react.md#motion). **(house choice)**
- **The section also serves _accessibility_,** since a gesture is a shortcut for a visible control. Added in the first review of #353, on 2026-12-10.
- **Building a drag on the page's scrolling** keeps the browser's own momentum, rubber-banding and accessibility. Writing it by hand is more code, and often feels worse. **(opinion)**
- **A gesture as a shortcut for a visible control** keeps every action reachable without one: by a screen reader, a switch or a mouse. **(house choice)**, from _accessibility_.
- **Swipe-to-dismiss bottom sheets** are [#348](https://github.com/DetweilerRyan/split/issues/348), which the owner filed with these rules.

## Fitting a narrow phone

- **320px** is WCAG 1.4.10, [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). **(evidence)** The widths a story is checked at belong to [Stories](../engineering/stories.md#viewing-them), so they're linked, not repeated.
- **Move first, then truncate the least important end** generalises the invite card at 320px. Its link moved onto its own row ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592457601)), then the owner accepted cutting its tail ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592629149)). **(house choice)**
- **Any grip, either hand,** not a thumb zone, as [the principles' sidecar](design-principles.meta.md#5-any-phone-across-the-table) says.
- **Target sizes live in [Accessibility](accessibility.md#targets),** so they have one owner.

## Across the table

- **"As wide as the screen allows"** replaced "large" in the third review of #353, on 2026-12-10, so the rule is testable. **(house choice)**
- **A large view of its own for what another person reads or scans** generalises the share dialog's large QR code. The owner chose it because the invite card's code is too small to scan across a table ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)). **(house choice)**
- **It moved here from _any phone, across the table_** in review on 2026-12-10, since it's a rule. The principle states the idea in its own words, and the section links up to it.

## Known exceptions

- **The offline strip and the invite card's Hide were the owner's first known gaps,** recorded on 2026-12-10, and [#346](https://github.com/DetweilerRyan/split/issues/346) fixes them. Each animates a layout property, not `transform` or `opacity`.
- **The rest came later the same day,** as #346 was widened: the easings, the progress bar and the pop with _continuity_, and the menu's missing entrance in the post-merge review. The dialogs' missing entrance is [#348](https://github.com/DetweilerRyan/split/issues/348)'s, since it turns them into sheets.
- **Reduced motion removing fades** was found in the first review of #353, on 2026-12-10: `RoomBackground.tsx` and `ShareButton.tsx` set `motion-reduce:transition-none` on opacity and colour transitions. The second review of #353, on 2026-12-10 added `InviteCard.tsx` and `RoomBar.tsx`, whose transitions include `opacity`. #346 was widened for it.
- **The toast, item rows and claim chips, and the +N bubble's pop on mount** were found in the second review of #353, on 2026-12-10, and #346 was widened for them. `Toast.tsx` renders its message only while there is one, with no transition. The bubble's label is keyed, so `animate-pop` runs when it mounts.
- **Share's faces were a third, until the owner's decision below.** #346 was narrowed to drop them.

## Movement others cause, in proportion

- **The owner decided on 2026-12-10 that Share's growing faces aren't an exception to _calm_.** The owner's words: "animating in the faces in the share button provides visual confirmation that others have actually joined the receipt room. it being this prominent also reinforces in the user the fact that this page is actually live and real time so when others add their claims, it's not as jarring when the ui updates". [The principles' sidecar](design-principles.meta.md#movement-others-cause) has the full decision.
- **The allowed and forbidden examples are the session's,** drawn from the owner's case. The sticky bar stays put while the page scrolls, so a move inside it doesn't shift what the person is reading. Reflowing the list, or moving a target under a finger, is what the first rule guards against. **(house choice)**
- **Easing `width` is allowed for a contained move,** because the move itself is sanctioned, and `transform` can't grow a box without scaling its contents. Share's faces slide with `translate` inside a container whose `width` eases, so only the bar's own items move. **(house choice)**
- **Share widening may shift the bar's other controls, within the bar, never outside it.** That's _calm_'s proportion rule: faces arriving matter enough to move the bar, not the page. The coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Reduced motion still makes it instant.** The move is allowed; the animation of it isn't required.
