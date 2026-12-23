# Layout and motion: reasons and sources

Why [Layout and motion](layout-and-motion.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules come from the owner's decisions of 2026-12-10, recorded in [the principles' sidecar](design-principles.meta.md#the-document). Each section names the principles it serves: _calm_, _just in time_, _honest interface_, _one shared table_, _continuity_ and _any phone, across the table_.

## What may move

- **The 500 ms window** is web.dev's: a layout shift within 500 ms of the user's input doesn't count towards [Cumulative Layout Shift](https://web.dev/articles/cls), since the user expects it. **(evidence)** web.dev says the flag is "only true for discrete input events, such as tap, click, or keypress". Extending the window to gestures is a **(house choice)**.
- **Keeping the layout still for others' changes** follows W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/), that content doesn't move unexpectedly. The case was the invite card, which the owner made static on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591351925) after research on shifts the user doesn't cause. **(evidence)**
- **Reserving space** is web.dev's own remedy for layout shift. **(evidence)**
- **"Otherwise, fade in place", and an addition that needs space not pushing content on screen (now "avoid"),** came in the sixth review of #353, on 2026-12-10. How such an addition waits, or where it lands, is an open question for that feature's design. The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**
- **What others add or remove fades in place,** so a change others cause avoids reflowing what the person is reading. **(house choice)**
- **Filtered lists moved to that feature's issue:** a row others take out of the filter staying in place, marked, and a row they bring in fading below or waiting above. The third and fourth reviews of #353 had added them. After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)** The documents keep the general rule that others' changes avoid reflowing what the person is reading.
- **A removal's gap closes at once, on screen or off, whoever removed the row.** An open gap reads as a mistake. A tap can't land on the wrong row, since a control that has just moved takes none. **(house choice)**
  - **Option not taken: closing the gap only off the screen, or once the person scrolls or taps elsewhere.** It moved nothing the person was reading, but left a hole in the list, and took far more code than the move it saved.
- **A list's change waits for the person's touch or scroll to end, and for a sheet to go,** so nothing moves under a finger or unseen. A change to what a row says moves nothing, so it doesn't wait. **(house choice)**
- **Controls that come with what others add to the room fade in place,** a carve-out from "a new action or control appears only on the person's own action". It's stated in _just in time_ alone since the fifth review of #353, on 2026-12-10, and this document links up to it. **(house choice)**
- **"Brief" was dropped from the allowed move** in the third review of #353, on 2026-12-10, since the springs set how long it takes. **(house choice)**
- **"Out of view" means no part of it is on screen,** the coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Only a new action or control waits for the person's own action or a load.** What others add to the room isn't covered by that rule; it fades in place. The coordinating session's call in the second review of #353, on 2026-12-10, which scoped "new content" down. **(house choice)**
- **The duplicate rule "Show others' routine changes with a fade or a colour change only"** was removed in the second review of #353, on 2026-12-10, since "change in place" and "fade in place" already say it. **(house choice)**
- **The 500 ms window became its own rule,** "Count a change as the person's own only when it starts within 500 ms", in the eighth review of #353, on 2026-12-10. **(house choice)**
- **"Never let an addition that needs space push content" now starts "Outside a move allowed above",** in the eighth review of #353, on 2026-12-10, so it doesn't forbid an allowed move. **(house choice)** It became "Outside the moves and insertions this section allows" later the same day, so it didn't forbid an insertion that can't wait. Once the rule said "avoid", it returned to "Outside a move allowed above". **(house choice)**
- **"Not allowed" became "Avoid" for reflowing what the person reads, and "Never" for moving a pressed control.** It matches the softened _calm_ of 2026-12-10. **(house choice)**
- **The additions rule says "avoid" too, and keeping the reader's place covers any move that can't be helped,** not only an insertion. **(house choice)**
- **Inserting above what the person is reading is a strong default to avoid, not an absolute.** The owner's feedback on 2026-12-10: "never is a strong word. there should be room for nuance. it should be restated to strongly avoid it and take special care when doing so". Anchoring the scroll position is that special care. **(house choice)**
- **Inserting above what the person is reading covers only what others or the network add.** The coordinating session's call in the tenth review of #353, on 2026-12-10. The person's own input, such as Undo, may restore content there. **(house choice)**
- **"Prefer" and "avoid" replaced "only" and "never"** for others' moves, closing a gap and the additions rule. Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**

## Animation

- **The section serves _continuity_,** the owner's ninth principle of 2026-12-10, as [the principles' sidecar](design-principles.meta.md#9-continuity) records. **(house choice)**
- **Springs, spatial for movement and effects for fades and colour,** are Material 3's, with the damping and stiffness values from Google's [Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md): "Spatial springs are used for animations that move something on screen", and "Effects springs are used to animate properties such as color or opacity". **(evidence)**
- **"Standard" is this repository's name for the springs.** Motion.md names them only by speed and kind, such as `motionSpringFastSpatial`, and uses neither "standard" nor "expressive" for them. **(house choice)**
- **No visible bounce** is the owner's choice: damping 0.9 overshoots too little to see. Material 3's bouncier expressive motion isn't used; that it exists is the session's knowledge of Material, not from Motion.md. **(house choice)**
- **Under about 400 ms** is Material 1's: "Transitions that exceed 400ms may feel too slow" ([duration and easing](https://m1.material.io/motion/duration-easing.html)). **(evidence)** It replaced the first draft's 250 to 500 ms.
- **"Within 1%"** gives the 400 ms check a tolerance, since a spring only approaches rest. The first review of #353, on 2026-12-10 added it, with the same tolerance for React's duration tokens. **(house choice)**
- **It checks the chosen spring, rather than setting a duration,** since a spring's stiffness and damping decide how long it takes. Material 1's "Elements entering the screen occur over 225ms", and its faster exits, were dropped in the post-merge review of #345 on 2026-12-10: a fixed duration contradicted the springs. **(house choice)**
- **A sheet taller than half the screen moves at the slow speed,** since it covers most of the screen. The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**
  - **Disagreement:** Motion.md gives the default spatial spring to a bottom sheet; this folder moves tall sheets at slow. **(house choice)**
- **Under reduced motion, a scroll-snapped sheet's own scroll still follows the finger,** since that's the browser's scrolling, not an animation the app adds. The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**
- **Sizing motion by distance** follows Material 1's [duration and easing](https://m1.material.io/motion/duration-easing.html) page: "Use longer durations when objects need to travel large distances". **(evidence)** Mapping fast, default and slow to a control, part of the screen and the whole screen is the coordinating session's. **(house choice)**
- **Growing from the opening control, and entering from an edge,** follow Material 1's [material motion](https://m1.material.io/motion/material-motion.html) and Apple's [motion guidelines](https://developer.apple.com/design/human-interface-guidelines/motion). **(evidence)**; Apple's page is unverified, since it wasn't reread.
- **Never blocking a tap, and redirecting from where the motion is,** follow Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/), on interruptible motion. **(evidence)**, unverified: the talk wasn't rechecked.
- **Crossfading a value, not counting through untrue numbers,** follows _honest interface_: an intermediate number was never the amount. Tabular figures keep the width, so nothing beside it moves. **(house choice)**
- **No motion on a control tapped many times, and avoiding animation on load,** are the coordinating session's rules, so motion marks a change rather than decorating. **(house choice)**
- **Reduced motion** is WCAG 2.3.3, [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), which concerns motion, not changes of opacity or colour. **(evidence)** So the owner's decision keeps fades of 150 ms or less and makes movement instant. The 150 ms limit is the owner's. **(house choice)**
- **Playing fades with the fast effects spring** is the post-merge review's wording of 2026-12-10, so reduced motion names a spring like every other rule. The same review stated the rule once, here, and left [React](../engineering/react.md#motion) only how it's coded. **(house choice)**
- **A claim's colour change fades like any other colour change.** "Keep movement off a control tapped many times" means no movement, not no fade. The fourth review's "changes at once" broke _continuity_, so the fifth review of #353, on 2026-12-10 dropped it. **(house choice)**
- **The flick's damping and the finger's starting velocity apply only to a drag that scrolling doesn't drive.** A scroll-driven swipe keeps the browser's own momentum. Scoped in the fifth review of #353, on 2026-12-10. **(house choice)**
- **Entering the room after choosing a name counts as the screen loading,** so animating in is avoided then too. The coordinating session's call in the third review of #353, on 2026-12-10. **(house choice)**
- **Pause, stop or hide after five seconds** is WCAG 2.2.2, [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html). **(evidence)**

- **How motion is written in code** belongs to [React](../engineering/react.md#motion), since it's code. Chrome's [`linear()` article](https://developer.chrome.com/docs/css-ui/css-linear-easing-function) shows how a spring becomes a CSS curve. **(evidence)**

- **0.8 for a flick** is the owner's decision of 2026-12-10, so a flick overshoots slightly. Apple's Music uses 80% damping for swipe-to-dismiss, as [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/) says: "if a gesture has momentum, and there isn't any overshoot, it can often feel broken or unsatisfying to have the motion follow that gesture". **(evidence)** for what Apple's Music does; how it feels is Apple's judgment. The quote was checked against the talk's transcript in the second review of #353, on 2026-12-10; the 80% figure is unverified: the talk wasn't rechecked.
- **A flick takes the stiffness its size's speed gives,** so a flicked sheet moves at a sheet's speed. Apple's source is Music's swipe-to-dismiss sheet, not a small control. Changed in the eleventh review of #353, on 2026-12-10. **(house choice)**
- **Functional motion by default, with a noticeable entrance only on a person's first arrival,** follows IBM Carbon's split of [productive and expressive motion](https://carbondesignsystem.com/elements/motion/overview/): "Reserve expressive motion for occasional, important moments". **(evidence)** "A person's first arrival" narrows Carbon's "occasional". **(house choice)** Applying it to a face arriving in Share is the coordinating session's. **(house choice)** The entrance may travel farther or scale from smaller, never on reconnecting, from the coordinating session's call in the seventh review of #353, on 2026-12-10. **(house choice)**
- **The rule doesn't use Carbon's word "expressive",** since the same section says Material's expressive motion isn't used. The post-merge review renamed it on 2026-12-10, and kept the standard springs for the entrance. **(house choice)**
- **The crossfade rule no longer repeats _continuity_'s "never counting through numbers",** trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**
- **What the room's first answer changes in a list already on the screen animates,** since the person can see the names it changes. **(house choice)**
  - **Option not taken: counting it as the screen loading,** which shows it at once with no animation. The names changed with nothing to show it.
  - **Cost:** several people who joined or left since the last visit all move at once, just after the room opens.
- **A move within the bar never shifts a control the person is pressing,** so a press doesn't land on another control. The coordinating session's call in the ninth review of #353, on 2026-12-10. **(house choice)**
- **The section also serves _accessibility_,** for its reduced-motion rules, from the ninth review of #353, on 2026-12-10. **(house choice)**
- **The reduced-motion rules became one bullet, with the scroll-snapped sheet under it,** in the tenth review of #353, on 2026-12-10. **(house choice)**
- **Transitions, the noticeable entrance, loading and the bar's outside are now "avoid" or "keep for".** "Never block a tap" is an invariant, so the rule keeps only the redirect. Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**
- **"Keep motion functional" and the noticeable entrance are one rule,** and the entrance plays on the others' phones, from the twelfth review of #353, on 2026-12-10. Reconnecting isn't an arrival, so it gets none. **(house choice)**
- **The flick's stiffness is its size's row in the springs table,** worded in the twelfth review of #353, on 2026-12-10. **(house choice)**
- **A scroll-snapped sheet opened or closed by a button or Escape scrolls smoothly,** so the browser's own timing moves it, as a drag does. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**
- **A removed thing with nowhere to go fades out, and what follows slides into its gap,** so the removal shows where it went. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**

## When a control takes a tap

The owner decided these on [#441](https://github.com/DetweilerRyan/split/issues/441), in a Claude Code session on 2026-12-16, after three rounds of research there. The owner's reasons are in [the principles' sidecar](design-principles.meta.md#when-a-control-takes-a-tap). How it's built, and why, is in [the tap guard's sidecar](../../src/components/ui/tapGuard.meta.md).

- **500 ms for everything, whatever caused the appearance,** the person's own tap included. There's no shorter time for content the person brought up. **(house choice)** The sources below put a person's see-read-decide-move time around half a second. The owner allowed about 250 ms for the finger's movement alone.
- **10 px counts as a move,** after Chrome's rule for iframes. **(house choice)**
- **A tap on a sheet's backdrop waits too,** so a double tap on an opener can't close the sheet it just opened. **(house choice)**
- **Steering stays instant:** a drag, a swipe, a scroll, and Escape. **(house choice)**
- **Rule 5, what a closing sheet uncovers, is (c), "always wait", as a trial.** The owner's words: "tentativly go with C for a tiral period. we may change it for b later" ([recorded](https://github.com/DetweilerRyan/split/issues/441#issuecomment-7781336886)). **(house choice)**
  - **It loses [#393](https://github.com/DetweilerRyan/split/pull/393)'s quick "pick Sam, then tap an item" second tap,** which now waits 500 ms. **(house choice)**
  - **The alternative to revisit is (b):** instant unless another phone changed the room while the sheet was up. The spike's table of options is [on #442](https://github.com/DetweilerRyan/split/issues/442#issuecomment-7780915704). **(house choice)**
  - **Wrong, under (c):** the item a closing sheet uncovers takes a tap at once because nothing changed under it. **(house choice)**
- **Nothing a leaving sheet still covers takes a tap,** from [#440](https://github.com/DetweilerRyan/split/issues/440). A second tap there reached the item beneath, which the person couldn't see. **(evidence)**, from a test.
- **The person's own scroll is exempt.** The owner's words: "Exempt your own scroll". Scroll-then-tap is the commonest thing a person does in the item list, as the spike noted. "Stopped" rests on the spike's 250 ms guess, to tune. **(house choice)**
- **Every control waits while a view transition plays.** The owner's words: "Yes, hold all". A sliding row can't be told reliably on a transition's first frame. **(house choice)**
- **Keyboard and screen readers act at once.** A held key's repeats are ignored on a control focus moved to without the person's own navigation. **(house choice)**
- **Reduced motion keeps the 500 ms.** The time to see and decide doesn't shrink with the animation. **(house choice)**
- **No visible change while a control waits,** so the screen doesn't flicker under every new sheet. **(house choice)**
- **"Let a new tap redirect the motion" became "a drag, a swipe, a scroll or Escape",** since a tap on what moves now waits. **(house choice)**
- **Sources,** gathered in the session of 2026-12-16 and listed on #441. This sidecar's links were added from the session's notes; none was reread. **(evidence)**, unverified:
  - Chromium's input protector for browser UI, which ignores input to a bubble shortly after it shows, and its [security guidance for browser UI](https://chromium.googlesource.com/chromium/src/+/main/docs/security/security-considerations-for-browser-ui.md);
  - Chrome discarding input to a cross-origin iframe that moved 10 px or more within the last 500 ms;
  - web.dev's [Cumulative Layout Shift](https://web.dev/articles/cls), and its 500 ms input window;
  - UIKit, which refuses touches on an animating view unless it's [allowed](https://developer.apple.com/documentation/uikit/uiview/animationoptions/allowuserinteraction);
  - Android's [tapjacking defences](https://developer.android.com/privacy-and-security/risks/tapjacking), and its [double-tap timeout](<https://developer.android.com/reference/android/view/ViewConfiguration#getDoubleTapTimeout()>);
  - Firefox's dialog enable delay, `security.dialog_enable_delay`, which restarts when the dialog is focused again;
  - Windows' foreground lock, in [`SetForegroundWindow`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setforegroundwindow);
  - studies of reaction, correction and stopping times, and of reading speed;
  - marking menus, where practised users act before the menu shows;
  - change blindness, where a change during motion goes unseen;
  - WCAG [2.4.11 Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), technique [C43](https://www.w3.org/WAI/WCAG22/Techniques/css/C43), and [2.2.1 Timing Adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html).

## Gestures

- **Following the finger one to one, carrying its velocity into the spring, and interrupting from where the motion is** are from Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/). **(evidence)**, unverified: the talk wasn't rechecked.
- **The `linear()` tokens for any motion that doesn't start from a drag** replaced "only for motion a tap starts" in the post-merge review of 2026-12-10. The old wording left no curve for motion others cause, such as a fade. The rule is about code, so the first review of #353, on 2026-12-10 left it only in [React](../engineering/react.md#motion). **(house choice)**
  - The nineteenth review of #353, on 2026-12-10, reworded it to motion "neither a drag nor the page's scrolling drives". A scroll-snapped sheet keeps the browser's scrolling. **(house choice)**
- **The section also serves _accessibility_,** since a gesture is a shortcut for a visible control. Added in the first review of #353, on 2026-12-10. **(house choice)**
- **Building a drag on the page's scrolling** keeps the browser's own momentum, rubber-banding and accessibility. Writing it by hand is more code, and often feels worse. **(opinion)**
- **A gesture as a shortcut for a visible control** keeps every action reachable without one: by a screen reader, a switch or a mouse. **(house choice)**, from _accessibility_.
- **Pointer-tracking code is now "prefer scrolling".** A gesture stays a shortcut, never the only way, since WCAG 2.5.1, [Pointer Gestures](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html), requires a single-pointer alternative **(evidence)**. Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**

## Fitting a narrow phone

- **320px** is WCAG 1.4.10, [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). **(evidence)** The widths a story is checked at belong to [Stories](../engineering/stories.md#viewing-them), so they're linked, not repeated.
- **Move first, then truncate the least important end** generalises the invite card at 320px. Its link moved onto its own row ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592457601)), then the owner accepted cutting its tail ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592629149)). **(house choice)**
- **Any grip, either hand,** not a thumb zone, as [the principles' sidecar](design-principles.meta.md#5-any-phone-across-the-table) says. **(house choice)**
- **Target sizes live in [Accessibility](accessibility.md#targets),** so they have one owner. **(house choice)**
- **"Avoid placing a control by where a thumb is assumed to reach"** replaced "Don't", in the twelfth review of #353, on 2026-12-10. **(house choice)**

## Across the table

- **"As wide as the screen allows"** replaced "large" in the third review of #353, on 2026-12-10, so the rule is testable. **(house choice)**
- **A large view of its own for what another person reads or scans** generalises the share dialog's large QR code. The owner chose it because the invite card's code is too small to scan across a table ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)). **(house choice)**
- **It moved here from _any phone, across the table_** in review on 2026-12-10, since it's a rule. The principle states the idea in its own words, and the section links up to it. **(house choice)**

## Movement others cause, in proportion

- **The owner decided on 2026-12-10 that Share's growing faces aren't an exception to _calm_.** The owner's words: "animating in the faces in the share button provides visual confirmation that others have actually joined the receipt room. it being this prominent also reinforces in the user the fact that this page is actually live and real time so when others add their claims, it's not as jarring when the ui updates". [The principles' sidecar](design-principles.meta.md#movement-others-cause) has the full decision. **(house choice)**
- **The allowed and forbidden examples are the session's,** drawn from the owner's case. A sticky bar stays put while the page scrolls, so a move inside it doesn't shift what the person is reading. Reflowing the list, or moving a target under a finger, is what the first rule guards against. **(house choice)**
- **Share widening may shift the bar's other controls within the bar, and avoids shifting anything outside it.** That's _calm_'s proportion rule: faces arriving matter enough to move the bar, not the page. The coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Share's faces stay as the documents' example of an allowed move,** since the owner settled that case. Elsewhere the rules use generic or made-up examples, from the tenth review of #353, on 2026-12-10. **(house choice)**
- **The bar rules say "a sticky bar's",** and no longer repeat the pressed-control invariant, which What may move links once. From the fourteenth review of #353, on 2026-12-10. **(house choice)**
- **Reduced motion still makes it instant.** The move is allowed; the animation of it isn't required. **(house choice)**
