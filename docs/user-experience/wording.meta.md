# Wording: reasons and sources

Why [Wording](wording.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules serve [_plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers), which the owner settled on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#3-plain-words) records.

## Terms

- **One term per concept** is Nielsen's heuristic 4, consistency and standards ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)).
- **The glossary's entries are the session's,** drawn from the words the app already shows, such as "receipt", "claimed", "phones" and "offline". Its "Not" column lists the words a library or another app would use. **(house choice)**
- **"Phone", not "device",** follows the full-room message the owner chose on [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059).
- **The known exceptions** are the owner's choice on 2026-12-10: list where the app breaks a rule, linking the issue that fixes it. [#344](https://github.com/DetweilerRyan/split/issues/344) is to be widened to cover "Participant name".
- **"Online" and "offline"** are the person's words that [Naming](../engineering/naming.md#a-domain-states-name) gives the domain's states, from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). Naming owns names in code; this document owns the words on screen. The two agree because both use the person's words.
- **"Share" is only the verb for sending the room link,** never what someone owes. The first draft kept the noun for what one person owes, which clashed with the Share button. The coordinating session decided it on 2026-12-10, settling the question the draft left open.
- **"Owes" is what one person pays for their items, tax and tip,** the coordinating session's call on 2026-12-10. The app showed no word for it on screen; "Card total" and "Receipt total" are totals of the bill.
- **The "Convert shares to" label still uses the noun,** so the document lists it as a known exception. [#344](https://github.com/DetweilerRyan/split/issues/344) was widened to rename it.

## Style

- **Sentence case and putting the key word first** follow the [GOV.UK style guide](https://www.gov.uk/guidance/style-guide) and [plainlanguage.gov](https://www.plainlanguage.gov/guidelines/).
- **"As a friend at the table would say it"** is _plain words_' test, the house's "table talk". **(house choice)**

## Messages

- **What happened, then what to do** is Nielsen's heuristic 9: error messages should "precisely indicate the problem, and constructively suggest a solution".
- **It moved here from [React](../engineering/react.md#code-design-principles)** on 2026-12-10, where it was a bullet under _deep modules_: "A message the user sees says what went wrong and what to do about it." The words on screen are this folder's, so React links here.
- **_Deep modules_' rule that an error says what went wrong and what to do** ([code design principles](../engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour)) stays there. It's about errors code raises, which an agent or a log reads, so it's a separate fact.

## People

- **Never single anyone out** is Calm Technology's "respect social norms" ([calmtech.com](https://calmtech.com)), folded into _calm_. Naming who hasn't paid in front of the table would shame them. **(opinion)**
