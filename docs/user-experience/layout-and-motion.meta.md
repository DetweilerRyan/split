# Layout and motion: reasons and sources

Why [Layout and motion](layout-and-motion.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules come from the owner's decisions of 2026-12-10, recorded in [the principles' sidecar](design-principles.meta.md#the-document). They serve [_calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap) and [_any phone, across the table_](design-principles.md#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite).

## What may move

- **The 500 ms window** is web.dev's: a layout shift within 500 ms of the user's input doesn't count towards [Cumulative Layout Shift](https://web.dev/articles/cls), since the user expects it.
- **Keeping the layout still for others' changes** follows W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/), that content doesn't move unexpectedly. The case was the invite card, which the owner made static on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591351925) after research on shifts the user doesn't cause.
- **Reserving space** is web.dev's own remedy for layout shift.

## Animation

- **The section serves _continuity_,** the owner's ninth principle of 2026-12-10, as [the principles' sidecar](design-principles.meta.md#9-continuity) records.
- **Springs, spatial for movement and effects for fades and colour,** are Material 3's, with the damping and stiffness values from Google's [Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md): "Spatial springs are used for animations that move something on screen", and "Effects springs are used to animate properties such as color or opacity".
- **No visible bounce** is the owner's choice: damping 0.9 overshoots too little to see, and Material's expressive springs aren't used. **(house choice)**
- **Under about 400 ms, entering in about 225 ms and leaving faster** are Material 1's: "Elements entering the screen occur over 225ms", "Elements leaving the screen occur over 195ms", and "Transitions that exceed 400ms may feel too slow" ([duration and easing](https://m1.material.io/motion/duration-easing.html)). They replaced the first draft's 250 to 500 ms.
- **Sizing motion by distance** follows the same page: "Use longer durations when objects need to travel large distances". Mapping fast, default and slow to a control, part of the screen and the whole screen is the coordinating session's. **(house choice)**
- **Growing from the opening control, and entering from an edge,** follow Material 1's [material motion](https://m1.material.io/motion/material-motion.html) and Apple's [motion guidelines](https://developer.apple.com/design/human-interface-guidelines/motion).
- **Never blocking a tap, and redirecting from where the motion is,** follow Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/), on interruptible motion.
- **Crossfading a value, not counting through untrue numbers,** follows _honest interface_: an intermediate number was never the amount. Tabular figures keep the width, so nothing beside it moves. **(house choice)**
- **No motion on a control tapped many times, and nothing animating in on load,** are the coordinating session's rules, so motion marks a change rather than decorating. **(opinion)**
- **`transform` and `opacity`** animate without moving the layout, so they cause no layout shift. **(opinion)**, from the session's knowledge of how browsers render, not a page read.
- **Reduced motion** is WCAG 2.3.3, [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), which concerns motion, not changes of opacity or colour. So the owner's decision keeps fades of 150 ms or less and makes movement instant. The 150 ms limit is the owner's. **(house choice)**
- **Pause, stop or hide after five seconds** is WCAG 2.2.2, [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).

- **How motion is written in code** belongs to [React](../engineering/react.md#motion), since it's code. Chrome's [`linear()` article](https://developer.chrome.com/docs/css-ui/css-linear-easing-function) shows how a spring becomes a CSS curve.
- **The new known exceptions,** Tailwind's default easing, `transition-all` on the progress bar, and the +N bubble's pop, are #346's, widened by the coordinating session.

- **About 0.8 for a flick** is the owner's decision of 2026-12-10. Apple's Music uses 80% damping for swipe-to-dismiss, as [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/) says. "If a gesture has momentum, and there isn't any overshoot, it can often feel broken."
- **Productive by default, expressive only once per person or room,** is IBM Carbon's split of [productive and expressive motion](https://carbondesignsystem.com/elements/motion/overview/). Applying it to a face arriving in Share is the coordinating session's. **(house choice)**

## Gestures

- The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session.
- **Following the finger one to one, carrying its velocity into the spring, and interrupting from where the motion is** are from Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/).
- **Building a drag on the page's scrolling** keeps the browser's own momentum, rubber-banding and accessibility. Writing it by hand is more code, and often feels worse. **(opinion)**
- **A gesture as a shortcut for a visible control** keeps every action reachable without one: by a screen reader, a switch or a mouse. **(house choice)**, from _accessibility_.
- **Swipe-to-dismiss bottom sheets** are [#348](https://github.com/DetweilerRyan/split/issues/348), which the owner filed with these rules.

## Fitting a narrow phone

- **320px** is WCAG 1.4.10, [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). The widths a story is checked at belong to [Stories](../engineering/stories.md#viewing-them), so they're linked, not repeated.
- **Move first, then truncate the least important end** generalises the invite card at 320px. Its link moved onto its own row ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592457601)), then the owner accepted cutting its tail ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592629149)).
- **Any grip, either hand,** not a thumb zone, as [the principles' sidecar](design-principles.meta.md#5-any-phone-across-the-table) says.
- **Target sizes live in [Accessibility](accessibility.md#targets),** so they have one owner.

## Across the table

- **A large view of its own for what another person reads or scans** generalises the share dialog's large QR code. The owner chose it because the invite card's code is too small to scan across a table ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)).
- **It moved here from _any phone, across the table_** in review on 2026-12-10, since it's a rule. The principle states the idea in its own words, and the section links up to it.

## Known exceptions

- **The two animations listed are the owner's known gaps,** recorded on 2026-12-10, and [#346](https://github.com/DetweilerRyan/split/issues/346) fixes them. Each animates a layout property, not `transform` or `opacity`, for a change the rules don't allow to move the layout.
- **Share's faces were a third, until the owner's decision below.** #346 was narrowed to drop them.

## Movement others cause, in proportion

- **The owner decided on 2026-12-10 that Share's growing faces aren't an exception to _calm_.** The owner's words: "animating in the faces in the share button provides visual confirmation that others have actually joined the receipt room. it being this prominent also reinforces in the user the fact that this page is actually live and real time so when others add their claims, it's not as jarring when the ui updates". [The principles' sidecar](design-principles.meta.md#movement-others-cause) has the full decision.
- **The allowed and forbidden examples are the session's,** drawn from the owner's case. The sticky bar stays put while the page scrolls, so a move inside it doesn't shift what the person is reading. Reflowing the list, or moving a target under a finger, is what the first rule guards against. **(house choice)**
- **Easing `width` is allowed for a contained move,** because the move itself is sanctioned, and `transform` can't grow a box without scaling its contents. Share's faces slide with `translate` inside a container whose `width` eases, so only the bar's own items move. **(house choice)**
- **Reduced motion still makes it instant.** The move is allowed; the animation of it isn't required.
