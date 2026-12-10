# Accessibility: reasons and sources

Why [Accessibility](accessibility.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**.

The owner made [_accessibility_](design-principles.md#8-accessibility-everything-works-by-any-sense-and-input) a principle of its own on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#the-document) records. The rules follow [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Rules and their criteria

| Rule                                        | Source                                                                                                                                                       |
| :------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Never colour alone                          | WCAG 1.4.1, [Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)                                                                    |
| A name starts with the visible text         | WCAG 2.5.3, [Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)                                                                  |
| Status in a status message, not a name      | WCAG 4.1.3, [Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)                                                              |
| At least 44 pixels                          | Apple's 44pt and Material's 48dp guidelines, above WCAG 2.5.8, [Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Never meaning by motion alone               | _Accessibility_ and _continuity_                                                                                                                             |
| Focus moves only on the person's own action | _Calm_'s test, applied to focus                                                                                                                              |

- **The WCAG criteria and the platforms' guidelines in the table** are **(evidence)**. The two rows that cite principles are **(house choice)**.

- **"Starts with" is stricter than 2.5.3,** which asks that the name contain the visible text, and advises putting it first. Requiring it first is the session's call. **(house choice)**
- **44, not 48,** as the smaller of the two platforms' figures, which fits a compact layout. **(house choice)**
- **44 became the floor on 2026-12-10,** with _continuity_'s additions, replacing "at least 24, aim for 44". WCAG 2.5.8's 24 is a minimum; padding lets a control look small and still meet 44. **(house choice)**
- **The bar's 40-pixel controls** are a known exception that #346 fixes, widened by the coordinating session.
- **The claim chips, the filter chips, the invite card's Hide and the details link** are also under 44. The post-merge review of 2026-12-10 found them in their classes: `py-1` with `text-xs` for the chips, `size-8` for Hide and `min-h-8` for the link. #346 was widened for them.
- **Never meaning by motion alone** extends _never colour alone_ to motion, which reduced motion can remove. **(house choice)**
- **Focus that moves on someone else's change** would take a screen-reader user somewhere they didn't go. Tying focus to _calm_ is the session's call. **(opinion)**
- **A status region that stays on the page** is how a screen reader hears a change to it. The offline message already works this way, since [#337](https://github.com/DetweilerRyan/split/pull/337). **(house choice)**

## Vibration

- **No vibration,** because iOS Safari has no Vibration API ([Can I use](https://caniuse.com/vibration)). The same tap would then feel different on two phones at the table, which _one shared table_ rules out. **(evidence)** for Safari's support; the rule is a **(house choice)**. The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session.
- **Apple's [guidance on haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)** expects haptics to match what a person sees and hears, consistently. A web app can't give that on every phone. **(opinion)**

## Share's name

- **Share's accessible name carries the room's status today,** such as how many people are here. A screen reader then repeats the status each time focus lands on Share.
- **The owner chose, on 2026-12-10, to name it just "Share",** and to announce the room's status once, when it changes, through a status message.
- **It's an app change, so it's [#344](https://github.com/DetweilerRyan/split/issues/344),** apart from the pull request that wrote these documents, which changed no app code. Until #344 merges, the button is the known exception the document lists, and the exception goes with it.

## Checking

- **axe runs in every story,** as [Stories](../engineering/stories.md#running-them) says, so the check isn't restated here.
- **axe catches only part of WCAG,** so the rules above still need a person's eye. **(opinion)**
