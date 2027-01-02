# Accessibility: reasons and sources

Why [Accessibility](accessibility.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The owner made [_accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) a principle of its own on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#the-document) records. The rules follow [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Rules and their criteria

| Rule                                   | Source                                                                                                                                                                                                                                                                                                |
| :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Never colour alone                     | WCAG 1.4.1, [Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)                                                                                                                                                                                                             |
| A name starts with the visible text    | WCAG 2.5.3, [Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)                                                                                                                                                                                                           |
| Status in a status message, not a name | WCAG 4.1.3, [Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)                                                                                                                                                                                                       |
| At least 44 pixels                     | Apple's [44pt](https://developer.apple.com/design/human-interface-guidelines/accessibility) and Material's [48dp](https://m3.material.io/foundations/designing/structure) guidelines, above WCAG 2.5.8, [Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Never meaning by motion alone          | _Accessibility_ and _continuity_                                                                                                                                                                                                                                                                      |
| Focus moves on the person's own action | _Calm_'s test, applied to focus                                                                                                                                                                                                                                                                       |

- **The WCAG criteria in the table** are **(evidence)**. 4.1.3 supports status messages; keeping a status out of a name, and announcing it once, are a **(house choice)**. Apple's and Material's pages render only with JavaScript, so their figures weren't read there on 2026-12-10: unverified. The two rows that cite principles are **(house choice)**.

- **"Starts with" is stricter than 2.5.3,** which asks that the name contain the visible text, and advises putting it first. Requiring it first follows the owner's brief for the principles. **(house choice)**
- **44, not 48,** as the smaller of the two platforms' figures, which fits a compact layout. **(house choice)**
- **44 became the floor on 2026-12-10,** with _continuity_'s additions, replacing "at least 24, aim for 44". WCAG 2.5.8's 24 is a minimum; padding lets a control look small and still meet 44. **(house choice)**
- **The colour and motion rules say only how to pair a cue,** since [_Accessibility_'s invariants](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) already say never to carry meaning by either alone. Trimmed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **Never meaning by motion alone** extends _never colour alone_ to motion, which reduced motion can remove. **(house choice)**
- **Where focus goes after a deletion, and after Undo, moved to that feature's issue.** The first to fourth reviews of #353 had added rules for each: Undo next in tab order after wherever focus is, the next or previous row or the list's heading after a deletion, and the restored row after Undo. After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)**
- **"Something sensible nearby, not the page"** is the general rule the documents keep, so a deletion doesn't drop focus. Undo stays reachable by keyboard and screen reader without focus moving to it. **(house choice)**
- **Focus that moves on someone else's change** would take a screen-reader user somewhere they didn't go. Tying focus to _calm_ is the session's call. **(opinion)**
- **A status region that stays on the page** is how a screen reader hears a change to it. **(evidence)** for the platform fact. **(evidence)** checked in the code on 2026-12-10: the offline message worked this way.
- **Moving focus for others' changes is now "avoid".** Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**
- **Focus moves to a new screen's heading,** so a screen reader starts at the top of what opened. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**

## Vibration

- **Avoiding vibration serves _accessibility_** because vibration is a cue only some people get, and some find it unpleasant. A person who can't feel it, or turns it off, would miss what it says. **(opinion)**
- **The section serves _accessibility_ only since the fifth review of #353, on 2026-12-10.** A second reason supports it: iOS Safari has no Vibration API ([Can I use](https://caniuse.com/vibration)). The same tap would then feel different on two phones at the table, which _one shared table_ rules out. **(evidence)** for Safari's support; the rule is a **(house choice)**.
- **Apple's [guidance on haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)** expects haptics to match what a person sees and hears, consistently. A web app can't give that on every phone. **(opinion)**
- **"Avoid vibration" replaced "Don't use vibration"** in the twelfth review of #353, on 2026-12-10, since vibration isn't an invariant. **(house choice)**

## Share's name

- **Share's accessible name carried the room's status,** such as how many people are here. **(evidence)** checked in the code on 2026-12-10. A screen reader then repeated the status each time focus landed on Share.
- **The owner chose, on 2026-12-10, to name it just "Share",** and to announce the room's status once, when it changes, through a status message. **(house choice)**
- **Alone, Share shows the word "Share", not "Invite",** so its name is always the word it shows (WCAG 2.5.3). The owner chose "Show 'Share' always" on #355, 2026-12-10. **(house choice)**
- **The status is announced once it has held for 2 seconds,** so a face that flickers or a moment's drop says nothing. Chosen on #355. **(house choice)**
- **How many are here is announced once after every load.** When #355 merged, on 2026-12-11, the room opened as `opening`, which said nothing. About 2 seconds after it connected, a screen reader heard "N people here", or "Only you here". The reviewer of #355 chose to keep it, on 2026-12-10, since it tells a person who's here once the room is ready. **(house choice)**
- **Reconnecting and offline say how many were here,** such as "Reconnecting. 3 people were here.", since the frozen faces show it and [Sync and collaboration](sync-and-collaboration.md#presence) asks for frozen presence to be said in words. Alone, the count is left out. Chosen on #355. **(house choice)**
- **Known limit, checked in the code on 2026-12-11: a status that changed while a dialog was open wasn't heard.** `showModal()` makes the rest of the page inert, the bar's status region included. A screen reader didn't hear it until the dialog closed, and then only if it changed again. The joining flow was being redesigned in [#339](https://github.com/DetweilerRyan/split/issues/339), so #355 built no way to hold and replay it. **(evidence)** On 2026-12-14, #339 put a joining screen in place of joining through a dialog, so a newcomer no longer joins with the page behind a dialog. The limit still held, checked in the code that day, while any sheet was open over the room, such as the identity sheet opened from the bar: nothing held and replayed the status. **(evidence)**
- **Known edge case, checked in `src/sync/whoIsHere.ts` on 2026-12-11: a `connecting` status from Liveblocks while online showed the room as opening.** `nextWhoIsHere` mapped `initial` and `connecting` to `opening` unless the phone was out of the room. The status then emptied, and the count was announced again once it was back online. **(evidence)**
- **Frozen faces dim to 80%, not 45%.** On 2026-12-11, at 45% their letters fell to about 2.6:1 against their faces; at 80% the faintest kept 4.9:1. Both were worked out from Tailwind's colours over Share's indigo. Chosen on #355. **(evidence)** for the ratios; the opacity is a **(house choice)**.
- **Reconnecting shows a badge with a refresh icon on Share,** as offline showed one with a crossed-out wifi icon on 2026-12-11, so the connection isn't told by the ring's colour alone. Chosen on #355. **(house choice)**

## Focus when someone else takes away what has it

- **Each screen chooses where focus goes when someone else's change takes away what has it.** What the next row does when pressed differs from list to list, so one rule would be wrong for some. In a table like a spreadsheet, the next row keeps a person's place. In a list where a press chooses someone, it puts a second press of Enter on the wrong person.
  - **Option not taken: leave focus alone, since someone else made the change.** The browser then drops it to the page's body, and a keyboard or screen reader user loses their place. The review of [#525](https://github.com/DetweilerRyan/split/pull/525) found this in Chromium and WebKit on 2026-12-23 ([#526](https://github.com/DetweilerRyan/split/issues/526)).
  - **Option not taken: always the next row.** It's the usual answer after a person's own deletion, but here they didn't ask for the change, and may be about to press.
  - **Option not taken: one answer for every empty list,** such as its words, then its heading. That suits a list people choose from. In a table they fill in, the control that adds a row keeps their place better.
  - **Option not taken: move focus only when a row is removed.** It's simpler to state, but someone adding the first row takes away the empty list's words too. What matters to the person is that what had focus has gone, whichever change took it.
  - **Cost:** each new list whose rows take focus needs the choice made, and a test of it.

## Checking

- **The axe check belongs to [Stories](../engineering/stories.md#running-them),** so the check isn't restated here. On 2026-12-10, axe ran in every story. **(house choice)**
- **axe catches only part of WCAG,** so the rules above still need a person's eye. **(opinion)**
