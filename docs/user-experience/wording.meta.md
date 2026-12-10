# Wording: reasons and sources

Why [Wording](wording.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules serve [_plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers), which the owner settled on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#3-plain-words) records.

## Terms

- **One term per concept** is Nielsen's heuristic 4, consistency and standards ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)).
- **The glossary's entries are the session's,** drawn from the words the app already shows, such as "receipt", "claimed", "phones" and "offline". Its "Not" column lists the words a library or another app would use. **(house choice)**
- **"Phone", not "device",** follows the full-room message the owner chose on [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059).
- **"Online" and "offline"** are the person's words that [Naming](../engineering/naming.md#a-domain-states-name) gives the domain's states, from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). Naming owns names in code; this document owns the words on screen. The two agree because both use the person's words.
- **"Share" is both a noun and the button's verb.** The glossary keeps the noun for what one person owes. The button shares the room link, a verb the glossary doesn't list. Whether that's a clash worth renaming is open.

## Style

- **Sentence case and putting the key word first** follow the [GOV.UK style guide](https://www.gov.uk/guidance/style-guide) and [plainlanguage.gov](https://www.plainlanguage.gov/guidelines/).
- **"As a friend at the table would say it"** is _plain words_' test, the house's "table talk". **(house choice)**

## Messages

- **What happened, then what to do** is Nielsen's heuristic 9: error messages should "precisely indicate the problem, and constructively suggest a solution".
- **It moved here from [React](../engineering/react.md#code-design-principles)** on 2026-12-10, where it was a bullet under _deep modules_: "A message the user sees says what went wrong and what to do about it." The words on screen are this folder's, so React links here.
- **_Deep modules_' rule that an error says what went wrong and what to do** ([code design principles](../engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour)) stays there. It's about errors code raises, which an agent or a log reads, so it's a separate fact.

## People

- **Never single anyone out** is Calm Technology's "respect social norms" ([calmtech.com](https://calmtech.com)), folded into _calm_. Naming who hasn't paid in front of the table would shame them. **(opinion)**
