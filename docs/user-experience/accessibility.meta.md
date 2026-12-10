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
- **The bar's 40-pixel controls** are a known exception that #346 fixes, widened by the coordinating session. **(house choice)**
- **The claim chips, the filter chips, the invite card's Hide and the details link** are also under 44. The post-merge review of 2026-12-10 found them in their classes: `py-1` with `text-xs` for the chips, `size-8` for Hide and `min-h-8` for the link. #346 was widened for them. **(evidence)**
- **The buttons, the identity dialog's buttons and the claim chips' colour-only state** were found in the first review of #353, on 2026-12-10, and #346 was widened for them. `button-primary` and `button-secondary` are `py-2` with `text-xs`, about 32 pixels. The identity dialog's name button is `p-1` with `text-sm`, and its Remove button `p-2` round a 14-pixel icon. A claimed chip differs from an unclaimed one only in its border, background and text colours. **(evidence)**
- **The close buttons, the `input` fields, the claim button and Share's colour-only ring** were found in the third review of #353, on 2026-12-10, and #346 or #344 was widened for them. The close buttons are `p-2` round an 18-pixel icon; `input` is `py-2` with `text-sm` and a border; the claim button is as tall as its text, about 20 pixels for a one-line item; Share's ring is amber or green from `whoIsHereDisplay.ts`. **(evidence)**
- **The colour and motion rules say only how to pair a cue,** since [_Accessibility_'s invariants](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) already say never to carry meaning by either alone. Trimmed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **Never meaning by motion alone** extends _never colour alone_ to motion, which reduced motion can remove. **(house choice)**
- **Where focus goes after a deletion, and after Undo, moved to [#346](https://github.com/DetweilerRyan/split/issues/346).** The first to fourth reviews of #353 had added rules for each: Undo next in tab order after wherever focus is, the next or previous row or the list's heading after a deletion, and the restored row after Undo. After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)**
- **"A sensible nearby control, not the page"** is the general rule the documents keep, so a deletion doesn't drop focus. Undo stays reachable by keyboard and screen reader without focus moving to it. **(house choice)**
- **Focus that moves on someone else's change** would take a screen-reader user somewhere they didn't go. Tying focus to _calm_ is the session's call. **(opinion)**
- **A status region that stays on the page** is how a screen reader hears a change to it. The offline message already works this way, since [#337](https://github.com/DetweilerRyan/split/pull/337). **(house choice)**
- **Moving focus for others' changes is now "avoid".** Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**

## Vibration

- **Avoiding vibration serves _accessibility_** because vibration is a cue only some people get, and some find it unpleasant. A person who can't feel it, or turns it off, would miss what it says. **(opinion)**
- **The section serves _accessibility_ only since the fifth review of #353, on 2026-12-10.** A second reason supports it: iOS Safari has no Vibration API ([Can I use](https://caniuse.com/vibration)). The same tap would then feel different on two phones at the table, which _one shared table_ rules out. **(evidence)** for Safari's support; the rule is a **(house choice)**.
- **Apple's [guidance on haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)** expects haptics to match what a person sees and hears, consistently. A web app can't give that on every phone. **(opinion)**
- **"Avoid vibration" replaced "Don't use vibration"** in the twelfth review of #353, on 2026-12-10, since vibration isn't an invariant. **(house choice)**

## Share's name

- **Share's accessible name carries the room's status today,** such as how many people are here. A screen reader then repeats the status each time focus lands on Share. **(evidence)**
- **The owner chose, on 2026-12-10, to name it just "Share",** and to announce the room's status once, when it changes, through a status message. **(house choice)**
- **It's an app change, so it's [#344](https://github.com/DetweilerRyan/split/issues/344),** apart from the pull request that wrote these documents, which changed no app code. Until #344 is done, the button is the known exception the document lists, and the exception goes with it. **(house choice)**

## Checking

- **axe runs in every story,** as [Stories](../engineering/stories.md#running-them) says, so the check isn't restated here. **(evidence)**
- **axe catches only part of WCAG,** so the rules above still need a person's eye. **(opinion)**
