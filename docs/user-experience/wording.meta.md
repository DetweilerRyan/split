# Wording: reasons and sources

Why [Wording](wording.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules serve [_plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers), which the owner settled on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#3-plain-words) records.

## Terms

- **One term per concept** is Nielsen's heuristic 4, consistency and standards ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)). **(evidence)**
- **The glossary's entries are the session's,** drawn from the words the app showed on 2026-12-10, such as "receipt", "claimed", "phones" and "offline". Its "Not" column lists the words a library or another app would use. **(house choice)**
- **"Phone", not "device",** follows the full-room message the owner chose on [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059). **(house choice)**
- **"Online" and "offline"** are the person's words that [Naming](../engineering/naming.md#a-domain-states-name) gives the domain's states, from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). Naming owns names in code; this document owns the words on screen. The two agree because both use the person's words. **(house choice)**
- **"Share" is only the verb for sending the room link,** never what someone owes. The first draft kept the noun for what one person owes, which clashed with the Share button. The coordinating session decided it on 2026-12-10, settling the question the draft left open. The rule's repeat of the glossary's Share row was trimmed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **"Owes" is what one person pays for their items, tax, service charge and tip,** the coordinating session's call on 2026-12-10. The post-merge review added service, which [Money](money.md#tax-service-charge-and-tip) splits like tax. **(house choice)** **(evidence)** checked in the code on 2026-12-10: the room showed no word for it; the home page's introduction said "what they owe".
- **"Use the glossary's term for each concept"** keeps only what this document adds to _plain words_' bullet, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**
- **"Tip" is the card and cash tips together, and "tax" is only what the receipt adds on top,** from the fifteenth review of #353, on 2026-12-10. The bill row now says "the tip". **(house choice)**
- **"Service charge" takes in a printed gratuity or service line,** so a receipt's own gratuity isn't confused with the tip the table adds. The coordinating session's call in the eighteenth review of #353, on 2026-12-10. **(house choice)**
- **A discount is an item with a negative amount,** so the rules for items cover it, from the fourteenth review of #353, on 2026-12-10. **(house choice)**
- **The key-word example is "Tip: €8.00", not a percentage,** since Money records the tip as an amount. Changed in the fourteenth review of #353, on 2026-12-10. **(house choice)**
- **A receipt's cash-rounding line is an item, not rounding,** since the receipt prints it, from the thirteenth review of #353, on 2026-12-10. **(house choice)**
- **The tax row is a definition only,** and Money states the rule against splitting included tax again. "Amount" left the receipt total's "Not" column, since amounts are a general word. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**

## Style

- **Sentence case and putting the key word first** follow the [GOV.UK style guide](https://www.gov.uk/guidance/style-guide) and [plainlanguage.gov](https://www.plainlanguage.gov/guidelines/). **(evidence)**
- **"As a friend at the table would say it"** is _plain words_' test, the house's "table talk". **(house choice)**

## Messages

- **Keeping refused text and saying why beside the field** follows the [GOV.UK Design System's patterns](https://design-system.service.gov.uk/patterns/). **(evidence)**

- **What happened, then what to do** is Nielsen's heuristic 9: error messages should "precisely indicate the problem, and constructively suggest a solution". **(evidence)**
- **It moved here from [React](../engineering/react.md#code-design-principles)** on 2026-12-10, where it was a bullet under _deep modules_: "A message the user sees says what went wrong and what to do about it." The words on screen are this folder's, so React links here. **(house choice)**
- **_Deep modules_' rule that an error says what went wrong and what to do** ([code design principles](../engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour)) stays there. It's about errors code raises, which an agent or a log reads, so it's a separate fact. **(house choice)**
- **"Give what happened and what to do as two short sentences"** keeps only what this document adds to _plain words_' bullet, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**

## Money

- **Currency codes when more than one currency shows** are from Shopify Polaris's [Formatting localized currency](https://polaris.shopify.com/foundations/formatting-localized-currency). That page now redirects, so the rule came from search results' snippets of it. **(evidence)**, unverified: read only in snippets; applying it here is a **(house choice)**.
- **The sign's place was left to `Intl.NumberFormat`,** which puts it where the viewer's locale does, such as -$4.20 in en-US. The first rule, from Polaris, put the minus before the symbol, which describes only en-US. The app formatted in the viewer's locale when checked in the code on 2026-12-10, so the post-merge review of 2026-12-10 replaced it. **(house choice)**

- **The money rules added on 2026-12-10,** with [Money](money.md): all minor digits, right-aligned tabular figures, one way to write a rate, "estimated" spelled out, and naming what an amount is. They came from the owner's research request on Stripe, Monzo and Shopify, as [Money's sidecar](money.meta.md#the-document) records. Stripe's [currencies](https://docs.stripe.com/currencies) backs the minor digits; Shopify's price display guidelines don't cover them. **(evidence)** The rest are house rules. **(house choice)**
- **The glossary's money rows** are the coordinating session's. **(house choice)**
- **"Bill" is everything the table pays, the receipt's items, tax and service charge, plus tips; "receipt" is the paper and its items, and "receipt total" its printed total.** The coordinating session's call in the second review of #353, on 2026-12-10, since "receipt" had meant both. **(house choice)**
- **"The receipt's items plus tips" replaced "the receipt total plus tips"** in the ninth review of #353, on 2026-12-10. The coordinating session chose it, since the printed total can disagree with the items. The tenth review of #353, on 2026-12-10 added tax and service charge, and "item" now excludes them, since [Money](money.md#tax-service-charge-and-tip) splits them by claims. **(evidence)** checked in the code on 2026-12-10: the bill's total was the items plus tips.
- **"Joining screen", "opening" and "reconnecting", and "room" as the shared page itself,** are the coordinating session's calls in the third review of #353, on 2026-12-10. "Opening" followed the domain state of that name in the code on 2026-12-10; "joining" was kept for the screen, so the two don't share a word. "Reconnecting" is already table talk, so it left the "Not" column for offline. **(house choice)**
- **"Shows more than one currency" is now the condition for both the code and the bare symbol,** from the third review of #353, on 2026-12-10. **(house choice)**
- **The converted-total and bare-symbol rules were dropped,** since the currency-code rule already covers both. The sign rule now names the locale, not the code API. From the fifteenth review of #353, on 2026-12-10. **(house choice)**
- **"Rounding" names what a split or a conversion moved,** since [Money](money.md#exact-amounts) rounds for both. Changed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **"Amount summary" is a made-up example** of an unnamed amount, replacing the app's "Per-person totals" in the sixth review of #353, on 2026-12-10, so the rule doesn't copy the code. **(house choice)**
- **"EUR 84.00" is what `Intl.NumberFormat` gives in en-US with `currencyDisplay: 'code'`,** checked in the ninth review of #353, on 2026-12-10. **(evidence)**
- **Tabular figures belong to [Layout and motion](layout-and-motion.md#animation),** for every changing number, from the ninth review of #353, on 2026-12-10. **(house choice)**

## People

- **Never single anyone out** is a **(house choice)** inspired by Calm Technology's "respect social norms" ([calmtech.com](https://calmtech.com)), folded into _calm_. That principle is about introducing technology gradually, not about people at a table. Naming who hasn't paid in front of the table would shame them. **(opinion)**
- **"Say what the table has left to do, not who hasn't done it"** keeps only what this document adds to _calm_'s bullet on singling anyone out, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**
