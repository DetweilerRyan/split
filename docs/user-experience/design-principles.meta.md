# User-experience design principles: reasons and sources

Where the [user-experience design principles](design-principles.md) come from, why they're written the way they are, and the decisions behind them. Read this only when changing or questioning a principle. Following them needs nothing from this file. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read. A decision of the owner's or a session's is a house choice.

## The document

The owner settled the content in a Claude Code session on 2026-12-10, after research in that session. [#345](https://github.com/DetweilerRyan/split/pull/345)'s description records them. The owner's decisions:

- **The principles sit at the altitude of the [code design principles](../engineering/code-design-principles.md):** a few named ways of deciding, each with how to decide and why. The detailed rules live in linked topic documents. So the reasons the code principles give for that shape, in [How the document is written](../engineering/code-design-principles.meta.md#how-the-document-is-written), hold here too. **(house choice)**
- **A new folder, `docs/user-experience/`,** as [the index's sidecar](README.meta.md) says. **(house choice)**
- **Eight principles: seven from the research, plus _accessibility_ as its own principle.** The owner chose that over folding accessibility into the others. _Continuity_ became the ninth later the same day, as [9. Continuity](#9-continuity) says. **(house choice)**
- **Money is _honest interface_'s main case, not a principle of its own:** the shares (past wording for what each person owes) always add up, visibly, with rounding shown. **(house choice)**
- **The owner decided the Share button's accessible name would become just "Share",** with the room's status announced once, when it changes, through a status message. That was an app change, outside this document's pull request. The rule is in [Accessibility](accessibility.md#names). **(house choice)**
- **"Own tap" became "own input (a tap, keypress or gesture)"** over the fifth and sixth reviews of #353, on 2026-12-10. It clarifies the owner's wording rather than changing it: gestures and the keyboard were always meant. The heading's anchor changed with it. **(house choice)**
- **_Honest interface_'s money sentence adds "plus what's unclaimed"** in the fifth review of #353, on 2026-12-10, since what everyone owes adds up to the bill only once nothing is unclaimed. **(house choice)**
- **_Continuity_ opens a thing "from what opened it, or from the edge it belongs to",** in the fifth review of #353, on 2026-12-10, so a sheet entering from its edge fits the principle. **(house choice)**
- **_Calm_'s first wording was the owner's:** "the layout moves only for the person's own tap; values others change update in place, where they'll look". The first draft, "move only what the person moved", read as narrower than the owner meant. **(house choice)** Softened later, as [Defaults and invariants](#defaults-and-invariants) says.
- **Claims show whose claim each one is, not who tapped it,** so _one shared table_ promises no credit for who changed what. **(house choice)**
- **Movement others cause may be in proportion to how much it matters,** so Share's growing faces aren't an exception to _calm_, as [Movement others cause](#movement-others-cause) says. **(house choice)**
- **Sync is described as it is, not as optimistic updates.** The owner's direction, given the same day while this document was written, is in [Sync and collaboration's sidecar](sync-and-collaboration.meta.md#the-owners-direction). **(house choice)**

`AGENTS.md`'s "Product guidance" paragraph moved into the introduction, reworded and with its meaning kept. It read: "Use a mobile-first design language consistent with the existing interface: prioritize clear hierarchy, compact layouts, touch-friendly controls, and important status information that remains easy to find on small screens." "Consistent with the existing interface" now covers the visual language only, since the introduction also says existing screens don't all follow the principles. **(house choice)**

## Where each principle comes from

Each principle's sources, and the decisions on #316 and after that it generalises. Every decision listed was the owner's, on 2026-12-10.

### 1. Calm

- **Sources:**
  - [Calm Technology](https://calmtech.com): technology should use the periphery, respect social norms, and use the minimum needed **(opinion)**.
  - W3C's [Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/): controls and content don't move unexpectedly, the user controls when content changes, and interruptions are limited **(evidence)**.
  - web.dev's [Cumulative Layout Shift](https://web.dev/articles/cls): a shift within 500 ms of the user's input doesn't count against the page. That's where [Layout and motion](layout-and-motion.md#what-may-move)'s 500 ms comes from **(evidence)**. web.dev counts only discrete input, such as a tap or keypress. Extending the window to gestures is a **(house choice)**.
  - Nielsen Norman Group on [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/): overused confirmations get dismissed without reading, and undo complements a confirmation rather than replacing it **(evidence)**.
- **It folds in forgiveness,** undo over confirm, **and social norms,** never singling anyone out. Neither became a principle of its own. **(house choice)** Calm Technology's "respect social norms" is about introducing technology gradually, so the rule is a house choice inspired by it, not its finding.
- **Decisions it came from:**
  - the invite card stays static, with a Hide control, so only the person's own tap changes its height ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591351925)) **(house choice)**;
  - the offline texture fades in and out ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575331066)) **(house choice)**;
  - deleting a receipt for everyone opens a confirm sheet, since it affects everyone ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451)). **(house choice)**
- **Disagreement:** Nielsen's first heuristic, visibility of system status ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)), favours showing others' changes. _Calm_ still shows them, in place and in reserved space, rather than hiding them. Where to draw that line is **(opinion)**.
- **_Calm_ avoids moving what the person is reading or about to tap, and keeps their place still when it can't be helped.** The owner chose on 2026-12-10 to soften "never moving" to match Layout and motion's insertion rule. **(house choice)**
- **Moving a control the person is pressing stays forbidden outright** in the topic documents, since a target moving under a finger causes mis-taps. The coordinating session's call the same day. **(house choice)**
- **Superseded: _Calm_'s interrupt example was "a long typed entry",** narrowed in the tenth review of #353, on 2026-12-10, the coordinating session's call. Feedback and states' confirm list says "deletes something else", so its typed-text case owns that one. **(house choice)**
- **_Calm_'s undo bullet is scoped to a change that removes or overwrites something,** and its interrupt bullet added "such as typed text". Both are the coordinating session's calls in the eighth review of #353, on 2026-12-10. **(house choice)** The example later became "a long typed entry", and then gave way to "interrupting rarely". **(house choice)**

### 2. Honest interface

- **Sources:**
  - Nielsen's heuristics 1, visibility of system status, and 9, helping users recover from errors ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)) **(evidence)**;
  - [deceptive.design](https://www.deceptive.design/)'s catalogue of interfaces that mislead **(evidence)**;
  - Ink & Switch's [local-first software](https://www.inkandswitch.com/essay/local-first/), whose "the network is optional" is why offline is a state to design, not an error **(opinion)**.
- **The name mirrors _honest types_** in the code principles. **(house choice)**
- **Decisions it came from:**
  - offline, the faces show who "were here", not who is ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830)) **(house choice)**;
  - no Delete item in the menu until it's built ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451)) **(house choice)**;
  - a full room says so, with no "Try again" and no workaround ([#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059)) **(house choice)**;
  - the offline message said changes "will sync when you reconnect", checked in the code on 2026-12-10. **(house choice)**, with no recorded discussion.
- **Limit:** an explained disabled control may serve better than a missing one for an action that's only unavailable for now. "No item that does nothing" is for features that aren't built. [Feedback and states](feedback-and-states.md#controls) draws that line. **(opinion)**

### 3. Plain words

- **Sources:**
  - [plainlanguage.gov's guidelines](https://www.plainlanguage.gov/guidelines/) and the [GOV.UK style guide](https://www.gov.uk/guidance/style-guide) **(evidence)**;
  - Nielsen's heuristics 2, match between the system and the real world, and 4, consistency, read as one term per concept ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)) **(evidence)**;
  - WCAG 2.5.3, [Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html), for "the same to eyes, ears and fingers" **(evidence)**.
- **"Table talk"** is this repository's phrase for the words friends at the meal use. **(house choice)**
- **Decisions it came from:**
  - the room's states named for the person, such as "were here" ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830)), which became [Naming](../engineering/naming.md#a-domain-states-name)'s domain-state rule **(house choice)**;
  - "phones" and "This room is full", in the same #338 comment. **(house choice)**

### 4. Just in time

- **"A new action or control" appears only on the person's own action or on load.** Controls that come with what others add to the room fade in place instead, as the principle now says, a carve-out the coordinating session moved into the rule text in the third review of #353, on 2026-12-10. What others add isn't covered; [Layout and motion](layout-and-motion.md#what-may-move) fades it in place. The coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Sources:** Nielsen Norman Group on [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/), and Nielsen's heuristic 6, recognition rather than recall **(evidence)**.
- **Decisions it came from:**
  - the invite card shows while the person is alone, when inviting is the job ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575795112)) **(house choice)**;
  - the card, the bar's Share and the menu all open one share dialog ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)) **(house choice)**;
  - the rarer actions moved into a ⋮ menu ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575021367)) **(house choice)**;
  - a newcomer sees what they're joining before committing ([#339](https://github.com/DetweilerRyan/split/issues/339#issuecomment-7594429056)). **(house choice)**
- **Disagreement:** Nielsen Norman Group on [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/): "it's rarely a good idea to offer multiple ways to progress to secondary options" **(evidence)**. The three ways into sharing are justified only while sharing is the job at its peak. **(opinion)**

### 5. Any phone, across the table

- **Sources:**
  - Luke Wroblewski, [Mobile First](https://www.lukew.com/ff/entry.asp?933) **(opinion)**;
  - WCAG 1.4.10, [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), for 320 CSS pixels **(evidence)**;
  - WCAG 2.5.8, [Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), for its 24-pixel minimum, with Apple's [44pt](https://developer.apple.com/design/human-interface-guidelines/accessibility) and Material's [48dp](https://m3.material.io/foundations/designing/structure) guidelines behind [Accessibility](accessibility.md#targets)'s 44-pixel floor. WCAG is **(evidence)**. Apple's and Material's pages render only with JavaScript, so their figures weren't read there on 2026-12-10: unverified;
  - Steven Hoober, [How Do Users Really Hold Mobile Devices?](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php): 49% held the phone in one hand, and grips change as people use it **(evidence)**.
- **"Any grip, either hand", not a "thumb zone".** Hoober is said to have disavowed the thumb-reach diagrams drawn from his study, so no rule here places controls by reach. No source stating the disavowal was found on 2026-12-10: unverified. **(anecdote)**
- **"Across the table" is a house idea, with no source.** It comes from how the app is used: a phone passed round, or held up for a code to be scanned. **(house choice)**
- **Decisions it came from:**
  - the receipt's heading moved out of the bar into the page ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7574427367)) **(house choice)**;
  - the invite card's link is cut short at 320px, accepted ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7592629149)) **(house choice)**;
  - the QR code is shown large in the share dialog, since the card's is too small to scan across a table ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7591706602)). **(house choice)**

### 6. Earned features

- **Sources:** the [government design principles](https://www.gov.uk/guidance/government-design-principles), "Do less" and "Do the hard work to make it simple", and Nielsen's heuristic 8, aesthetic and minimalist design **(evidence)**.
- **It mirrors _earned complexity_** in the code principles, for what a person sees. **(house choice)**
- **Limit:** simple to use can mean more work behind one screen, as GOV.UK's "do the hard work" says, so this isn't a case against building. **(opinion)**
- **Decisions it came from:**
  - "keep this simple" for a full room, in the same #338 comment, with the WebRTC options for more phones set aside **(house choice)**;
  - side-by-side phone widths in Storybook deferred. **(house choice)**

### 7. One shared table

- **Sources:**
  - Ink & Switch's [local-first software](https://www.inkandswitch.com/essay/local-first/): "no spinners", and "the network is optional" **(opinion)**;
  - Figma showing who changed what, from the session's knowledge of the product. The linked post, [How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/), covers only the sync technology. On 2026-12-10, the room showed whose claim each one was instead, since that was all it stored, as [Sync and collaboration's sidecar](sync-and-collaboration.meta.md#the-owners-direction) says **(anecdote)**, unverified;
  - the [Doherty threshold](https://lawsofux.com/doherty-threshold/), about 400 ms. The linked page says it's from a 1982 paper by Doherty and Thadani in the IBM Systems Journal. The original wasn't read, so it's kept as a guide, not a limit **(evidence)**, unverified.
- **How a conflict shows is a design choice, not a property of the data.** **(opinion)**
- **"Your own taps never wait" isn't called optimistic,** at the owner's direction. On 2026-12-10, nothing waited on a server to confirm, as [Sync and collaboration's sidecar](sync-and-collaboration.meta.md#the-owners-direction) says. **(house choice)**
- **Decisions it came from:**
  - presence shows only who's online, and freezes while your phone is offline ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590787413)) **(house choice)**;
  - nobody is in the room until they've said who they are ([#339](https://github.com/DetweilerRyan/split/issues/339#issuecomment-7594429056)). **(house choice)**

### 8. Accessibility

- **The owner's choice,** as a principle of its own **(house choice)**, like GOV.UK's "This is for everyone" in its [government design principles](https://www.gov.uk/guidance/government-design-principles) **(evidence)**.
- **Sources:**
  - [WCAG 2.2](https://www.w3.org/TR/WCAG22/), whose four principles, perceivable, operable, understandable and robust, give the test **(evidence)**;
  - Microsoft's [Inclusive Design](https://inclusive.microsoft.design/): "solve for one, extend to many" **(opinion)**, as a design manifesto.
- **"Honouring the person's setting to reduce motion" replaced "Letting a person turn movement off"** in the eighth review of #353, on 2026-12-10. The person sets it on the phone, not in the app. **(house choice)**

### 9. Continuity

- **The owner asked for Material Design's motion guidance** on 2026-12-10: "i'm fond of the material as metaphor concept … nothing in the real world simply appears in front of us and therefore fluid physics/spring based motion when things change in a ui is very important". The owner's four decisions:
  1. **_Continuity_ is a ninth principle,** not a line in _calm_. **(house choice)**
  2. **Material 3's springs, with no visible bounce:** damping 0.9 for movement, and 1 for fades and colour. Material's expressive overshoot isn't used. **(house choice)**
  3. **Reduced motion makes movement instant, and keeps fades of 150 ms or less.** This replaced "every change instant". **(house choice)**
  4. **These additions go in [#345](https://github.com/DetweilerRyan/split/pull/345).** **(house choice)**
- **Sources:**
  - Material Design 1's [introduction](https://webarchive.library.unt.edu/web/20160706101945mp_/http://www.google.com/design/spec/material-design/introduction.html) (archived), whose "material as metaphor" is the owner's starting point **(evidence)**;
  - Material 1's [material motion](https://m1.material.io/motion/material-motion.html) and [duration and easing](https://m1.material.io/motion/duration-easing.html) pages **(evidence)**;
  - Material 3's springs, from Google's [Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md) in its Android components repository. The m3.material.io pages render only with JavaScript, so the values were read there instead **(evidence)**;
  - Apple's [Human Interface Guidelines on motion](https://developer.apple.com/design/human-interface-guidelines/motion) and [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/) from WWDC 2018. **(evidence)**, unverified: neither was reread.
- **The statement and the decide-by question are the coordinating session's wording,** from those sources. That a change with no visible path makes a person rebuild the screen is the principle's reason, not a measured finding. **(opinion)**
- **No visible bounce** is the owner's choice over Material 3's bouncier expressive motion, so motion stays quiet beside _calm_. **(house choice)**
- **Motion.md labels its springs only by speed and kind,** never "standard" or "expressive". Calling the springs used "standard" is this repository's name, and that Material 3 has expressive motion is the session's knowledge of Material, not from Motion.md. **(house choice)**
- **A slight overshoot for a flicked gesture only** is the owner's decision of 2026-12-10, after a survey of other guidelines. Apple's [Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/): "if a gesture has momentum, and there isn't any overshoot, it can often feel broken or unsatisfying to have the motion follow that gesture". **(evidence)**, checked against the talk's transcript in the second review of #353, on 2026-12-10. The survey's other ideas are listed [below](#the-survey-of-other-guidelines).
- **Following the finger, and carrying on at its speed,** are from the same talk. **(evidence)**, unverified: the talk wasn't rechecked.
- **The overshoot example is a flicked card,** since a sheet uses scrolling's own momentum. Changed in the tenth review of #353, on 2026-12-10. **(house choice)**
- **Superseded: "After the screen loads, nothing pops in, vanishes or jumps"** replaced "Nothing appears" over the two reviews of #353, on 2026-12-10, so the principle agrees with the rule that nothing animates in on load. **(house choice)** Softened later, as [Defaults and invariants](#defaults-and-invariants) says.

## When two principles pull apart

- **Honest interface over earned features for a reachable state.** #338's message is the model: minimal and honest, with no workaround. **(house choice)**
- **Calm bounds just in time,** so a timely action doesn't arrive by moving the screen under the person. **(house choice)**
- **Calm bounds honest interface on delivery,** so telling the truth doesn't become an interruption. **(house choice)**

The three precedences came from the session's research and the owner settled them with the principles. The wording is the session's. **(house choice)**

- **Calm and continuity split whether from how.** _Calm_ decides whether others' changes may move anything; _continuity_ decides how any change looks. So others' routine changes fade in place. The wording is the coordinating session's, from the owner's decisions on _continuity_. **(house choice)**
- **Accessibility bounds continuity,** from the owner's third decision on reduced motion. **(house choice)**
- **Honest interface and one shared table can outweigh calm, in proportion,** from the owner's decision on [movement others cause](#movement-others-cause). **(house choice)**

## When a control takes a tap

The owner's decisions of 2026-12-16 on [#441](https://github.com/DetweilerRyan/split/issues/441), after three rounds of research in a Claude Code session that day. [Layout and motion's sidecar](layout-and-motion.meta.md#when-a-control-takes-a-tap) holds the sources.

- **Why:** the owner's words, on #441: "it happens to me all the time with notifications on my phone. i go to tap an input on the top of the screen and a notification begins to appear under my finger as it is moving to tap the input and instead of the input i tap the notification which then opens the app that the notification triggered from. i had zero intent to click on the app notification". And: "if i tap on a button that opens a sheet, theres no way i as a human am able to read the contents of the sheet as it's animating upwards in less than 500 ms let alone decide to click on something inside it while it's moving." **(house choice)**
- **_Calm_ gained the invariant "Never let a tap activate a control the person couldn't yet have seen where it is".** A tap on something that moved under the finger is the mis-tap _calm_ guards against. **(house choice)**
- **_Continuity_'s invariant became "Never hold up a drag, a swipe, a scroll or Escape while something moves".** **(house choice)**
  - **Superseded: "Never block a tap while something animates",** from 2026-12-10. The owner disagreed with it for content that appears or moves under a finger already on its way. Steering stays instant, so motion can still be redirected. **(house choice)**
  - **Wrong, by the new invariants:** a tap on a sheet's button while the sheet still rises acts. So does a tap on a row another phone's change just pushed under the finger. **(house choice)**

## Limits of the research

- **Most sources are guidelines and heuristics, not studies** of a bill split at a table. Applying them here is this document's reading. **(opinion)**
- **The Doherty threshold rests on one 1982 paper,** read about only on a secondary page, so it's a guide. **(opinion)**
- **Hoober's grip figures are from 2013,** before today's larger phones. Only "grips change" is relied on. **(opinion)**
- **The research was done once, in one session,** and only the pages linked here were read. **(house choice)**

## The survey of other guidelines

The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session. Each topic document's sidecar gives its sources.

1. A slight overshoot for a flicked gesture only, in _continuity_ and [Layout and motion](layout-and-motion.meta.md#animation). **(house choice)**
2. Gestures that follow the finger, carry its velocity, build on scrolling and stand in for a visible control ([Layout and motion](layout-and-motion.meta.md#gestures)). **(house choice)**
3. Functional motion by default, with a more noticeable entrance on a person's first arrival in a room ([Layout and motion](layout-and-motion.meta.md#animation)). **(house choice)**
4. A press shown on touch-down, acted on at release, and cancelled by a scroll ([Feedback and states](feedback-and-states.meta.md#pressing)). **(house choice)**
5. A finished state ([Feedback and states](feedback-and-states.meta.md#states)). **(house choice)**
6. Sheets with one "Done", one closing path, and one at a time ([Feedback and states](feedback-and-states.meta.md#sheets)). **(house choice)**
7. Refused text kept, with the reason beside the field ([Wording](wording.meta.md#messages)). **(house choice)**
8. Currency codes when more than one currency shows ([Wording](wording.meta.md#money)). **(house choice)**
9. No vibration ([Accessibility](accessibility.meta.md#vibration)). **(house choice)**

## Movement others cause

The owner's decision on 2026-12-10, after review round 1 listed Share's growing faces as an exception to _calm_. The owner asked to:

> "add some nuance that allows for the honest interface (or a different more relevant principle) to justify un-initiated movement and or displacement that is obtrusive in proportion to the relevance and importance of the visual change/update is to the end user. ie. animating in the faces in the share button provides visual confirmation that others have actually joined the receipt room. it being this prominent also reinforces in the user the fact that this page is actually live and real time so when others add their claims, it's not as jarring when the ui updates because their expectations have been set that the ui may update because of other people's input."

- **So _calm_ keeps its default,** that mostly the person's own input moves the layout, and adds a test of proportion for changes others cause. **(house choice)**
- **_Honest interface_ and _one shared table_ give the justification:** the move shows what's true, that people joined, and that the room is live. **(house choice)**
- **Sources that support it:**
  - Nielsen's first heuristic, visibility of system status ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)), which _calm_'s sources were already in tension with **(evidence)**;
  - presence indicators in multiplayer tools, such as the avatars Figma shows of who's in a file ([How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)). That Figma's avatars appear in its toolbar is the session's knowledge of the product, not something that page was read for. **(anecdote)**, unverified
- **The proportionality test is a house rule.** No source states it; it's how this repository resolves the tension between _calm_ and visibility of status. **(house choice)**
- **That an early visible update makes later ones less jarring is the owner's reasoning,** not a finding of a study. **(opinion)**

## Principles as axioms

The owner's inline comment on [#345](https://github.com/DetweilerRyan/split/pull/345), on 2026-12-10:

> "these design principles should be treated as axioms and should not reference other docs in order to better explain the principles. these principles should stand on their own. the topic docs containing specifics will reference this doc and its principles. make sure this is clear in the intro to this doc."

- **So the principles document links to no other but this sidecar.** Each principle, its "apply it by" bullets and the precedences are stated in their own words, at the principle's altitude. **(house choice)**
- **The topic documents link up instead:** each section names the principle or principles it serves. A bullet that only delegated, such as "as Layout and motion says", became the idea in a few words, and its specific rule stayed in its topic document. **(house choice)**
- **_Earned features_ no longer points to _earned complexity_** in the code principles. It still mirrors it, as [6. Earned features](#6-earned-features) says. **(house choice)**
- **The code principles get the same treatment separately,** not in this pull request. **(house choice)**
- **The first draft followed the code principles' shape,** whose "apply it by" bullets link down to the documents holding the rules. The owner chose the axiom form for this document first. **(house choice)**

## Defaults and invariants

The owner's decisions of 2026-12-10, answering how many review findings came from absolutes, and which deserve nuance. **(house choice)**

- **Why:** in the fifth to tenth reviews of #353, about half the important findings came from an absolute rule meeting a settled case. Examples are Share's faces, an Undo above the reader, and an insertion that can't wait. **(house choice)**
- **The principles are strong defaults,** weighed against each other as "When two principles pull apart" says. **(house choice)**
- **A short list of named invariants is absolute.** Each guards against harm no other principle outweighs: a lost cue, a mis-tap, a blocked tap, a person singled out, a nudged tip, or money that doesn't add up. **(house choice)** On 2026-12-16 "a blocked tap" became a blocked drag, swipe, scroll or Escape, and a tap on what the person couldn't see joined the list, as [When a control takes a tap](#when-a-control-takes-a-tap) says. **(house choice)**
- **Each invariant is stated once, and applied by name where a topic rule needs it,** under the principle it belongs to. It first sat in a separate Invariants section. **(house choice)**
- **_Calm_'s headline became "Mostly the person's own input moves the layout; others' changes move it only as much as they matter".** The old "moves only for the person's own input" was the owner's wording. **(house choice)**
- **_Continuity_ became "Avoid things popping in or vanishing; show where they came from",** replacing "nothing pops in, vanishes or jumps". **(house choice)**
- **_Calm_ interrupts "rarely, for what ends the room or can't be undone",** replacing a closed "only for…" list. Feedback and states' confirm list now gives the common cases. **(house choice)**
- **Topic documents say "never" only for an invariant, a hard technical fact, or a definition.** Elsewhere they say "avoid" or "prefer", with what to do when it can't be helped. The 44px target and 320px rules stay as stated. **(house choice)**
- **The invariants moved into their principles' sections,** each as a short **Invariants** list at the end, on 2026-12-10. The owner's words: "i'd prefer that the invariants for each principle be listed in their own sections". The separate section was removed. **(house choice)**
- **The split's own figures aren't singling out; calling out one person's lapse or choice is.** Added to _calm_'s invariant in the thirteenth review of #353, on 2026-12-10, the coordinating session's call. Money's tip rules now link to it. **(house choice)**
- **A press ends when its tap is cancelled,** so a swipe that starts on a control doesn't count as moving a pressed control. The coordinating session's call in the twelfth review of #353, on 2026-12-10. **(house choice)**
- **"Never" also fits a definition,** such as a glossary term's meaning, from the twelfth review of #353, on 2026-12-10. **(house choice)**
- **"Your own taps never wait and never get lost" in _one shared table_ stays,** since it stated what the room's local-first design guaranteed on 2026-12-10. **(house choice)**
