# Wording: reasons and sources

Why [Wording](wording.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules serve [_plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers), which the owner settled on 2026-12-10, as [the principles' sidecar](design-principles.meta.md#3-plain-words) records.

## Terms

- **One term per concept** is Nielsen's heuristic 4, consistency and standards ([ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)). **(evidence)**
- **The glossary's entries are the session's,** drawn from the words the app already shows, such as "receipt", "claimed", "phones" and "offline". Its "Not" column lists the words a library or another app would use. **(house choice)**
- **"Phone", not "device",** follows the full-room message the owner chose on [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059). **(house choice)**
- **The known exceptions** are the owner's choice on 2026-12-10: list where the app breaks a rule, linking the issue that fixes it. [#344](https://github.com/DetweilerRyan/split/issues/344) was widened to cover "Participant name". **(house choice)**
- **"Online" and "offline"** are the person's words that [Naming](../engineering/naming.md#a-domain-states-name) gives the domain's states, from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). Naming owns names in code; this document owns the words on screen. The two agree because both use the person's words. **(house choice)**
- **"Share" is only the verb for sending the room link,** never what someone owes. The first draft kept the noun for what one person owes, which clashed with the Share button. The coordinating session decided it on 2026-12-10, settling the question the draft left open. The rule's repeat of the glossary's Share row was trimmed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **"Owes" is what one person pays for their items, tax, service charge and tip,** the coordinating session's call on 2026-12-10. The post-merge review added service, which [Money](money.md#tax-service-charge-and-tip) splits like tax. **(house choice)** The app showed no word for it on screen; "Card total" and "Receipt total" are totals of the bill.
- **The "Convert shares to" label still uses the noun,** so the document lists it as a known exception. [#344](https://github.com/DetweilerRyan/split/issues/344) was widened to rename it. **(house choice)**
- **"Use the glossary's term for each concept"** keeps only what this document adds to _plain words_' bullet, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**
- **A receipt's cash-rounding line is an item, not rounding,** since the receipt prints it, from the thirteenth review of #353, on 2026-12-10. **(house choice)**

## Style

- **Sentence case and putting the key word first** follow the [GOV.UK style guide](https://www.gov.uk/guidance/style-guide) and [plainlanguage.gov](https://www.plainlanguage.gov/guidelines/). **(evidence)**
- **"As a friend at the table would say it"** is _plain words_' test, the house's "table talk". **(house choice)**

## Messages

- **Keeping refused text and saying why beside the field** follows the [GOV.UK Design System's patterns](https://design-system.service.gov.uk/patterns/). **(evidence)** The app's decimal field already does both, checked on 2026-12-10. The name field doesn't: a refused name shows its message in a toast, and the field clears what was typed (`useIdentity.ts`, `IdentityModal.tsx`). The post-merge review found it, and #344 was widened for it.

- **What happened, then what to do** is Nielsen's heuristic 9: error messages should "precisely indicate the problem, and constructively suggest a solution". **(evidence)**
- **It moved here from [React](../engineering/react.md#code-design-principles)** on 2026-12-10, where it was a bullet under _deep modules_: "A message the user sees says what went wrong and what to do about it." The words on screen are this folder's, so React links here. **(house choice)**
- **_Deep modules_' rule that an error says what went wrong and what to do** ([code design principles](../engineering/code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour)) stays there. It's about errors code raises, which an agent or a log reads, so it's a separate fact. **(house choice)**
- **"Give what happened and what to do as two short sentences"** keeps only what this document adds to _plain words_' bullet, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**

## Money

- **Currency codes when more than one currency shows** are from Shopify Polaris's [Formatting localized currency](https://polaris.shopify.com/foundations/formatting-localized-currency). That page now redirects, so the rule came from search results' snippets of it. **(evidence)**, unverified: read only in snippets; applying it here is a **(house choice)**.
- **The sign's place is left to `Intl.NumberFormat`,** which puts it where the viewer's locale does, such as -$4.20 in en-US. The first rule, from Polaris, put the minus before the symbol, which describes only en-US. The app formats in the viewer's locale, so the post-merge review of 2026-12-10 replaced it. **(house choice)**
- **The known gap was checked in the code on 2026-12-10:** `formatMoney` formats with the locale's currency symbol, and `ParticipantCards.tsx` shows a converted total above the receipt-currency total that way. With USD and EUR, a person sees "$" and "€" with no code, and "$" alone can mean several currencies. **(evidence)**

- **The money rules added on 2026-12-10,** with [Money](money.md): all minor digits, right-aligned tabular figures, one way to write a rate, "estimated" spelled out, and naming what an amount is. They came from the owner's research request on Stripe, Monzo and Shopify, as [Money's sidecar](money.meta.md#the-document) records. Stripe's [currencies](https://docs.stripe.com/currencies) backs the minor digits; Shopify's price display guidelines don't cover them. **(evidence)** The rest are house rules. **(house choice)**
- **The glossary's money rows** are the coordinating session's. **(house choice)**
- **"Bill" is everything the table pays, the receipt's items, tax and service charge, plus tips; "receipt" is the paper and its items, and "receipt total" its printed total.** The coordinating session's call in the second review of #353, on 2026-12-10, since "receipt" had meant both. The identity picker's "Who are you on this bill?" still fits. **(house choice)**
- **"The receipt's items plus tips" replaced "the receipt total plus tips"** in the ninth review of #353, on 2026-12-10. The coordinating session chose it, since the printed total can disagree with the items. The tenth review of #353, on 2026-12-10 added tax and service charge, and "item" now excludes them, since [#352](https://github.com/DetweilerRyan/split/issues/352) splits them by claims. `math.ts` computes `grandTotal` from the items plus tips. **(evidence)**
- **"Joining screen", "opening" and "reconnecting", and "room" as the shared page itself,** are the coordinating session's calls in the third review of #353, on 2026-12-10. "Opening" follows the domain state of that name in `whoIsHereDisplay.ts`; "joining" was kept for the screen, so the two don't share a word. "Reconnecting" is already table talk, so it left the "Not" column for offline. **(house choice)**
- **"Shows more than one currency" is now the condition for both the code and the bare symbol,** and "Amounts show only the locale's symbol" is the exception's wording, both from the third review of #353, on 2026-12-10. **(house choice)**
- **"No participants yet.", "Connected", "Reconnecting" and the two close buttons' names** were found in the second review of #353, on 2026-12-10, and #344 was widened for them. **(evidence)**
- **"Live P2P session", the page title, "Items subtotal", "Exchange rate" and "line items"** were found in the third review of #353, on 2026-12-10, and #344 was widened for them. **(evidence)**
- **The Share exception now names "Connecting" and "Connected".** The opening state's name is "Share. Connecting" in `whoIsHereDisplay.ts`. "Reconnecting" left the exception, since the glossary now uses it. **(evidence)**
- **"Rounding" names what a split or a conversion moved,** since [Money](money.md#exact-amounts) rounds for both. Changed in the seventh review of #353, on 2026-12-10. **(house choice)**
- **"Amount summary" is a made-up example** of an unnamed amount, replacing the app's "Per-person totals" in the sixth review of #353, on 2026-12-10, so the rule doesn't copy the code. **(house choice)**
- **The known gaps** were checked in `ParticipantCards.tsx` on 2026-12-10: its heading reads "Per-person totals", and an estimated total reads "est.". The first review of #353, on 2026-12-10 added `ReceiptSummary.tsx`, which shows a converted total by symbol too, and writes the rate as "1.0832 USD / EUR" where `ParticipantCards.tsx` writes "1 EUR = 1.0832 USD". The heading is [#350](https://github.com/DetweilerRyan/split/issues/350)'s; "est." is [#351](https://github.com/DetweilerRyan/split/issues/351)'s, since it's about the rate. **(evidence)**
- **"EUR 84.00" is what `Intl.NumberFormat` gives in en-US with `currencyDisplay: 'code'`,** checked in the ninth review of #353, on 2026-12-10. **(evidence)**
- **Tabular figures belong to [Layout and motion](layout-and-motion.md#animation),** for every changing number, from the ninth review of #353, on 2026-12-10. **(house choice)**

## People

- **Never single anyone out** is a **(house choice)** inspired by Calm Technology's "respect social norms" ([calmtech.com](https://calmtech.com)), folded into _calm_. That principle is about introducing technology gradually, not about people at a table. Naming who hasn't paid in front of the table would shame them. **(opinion)**
- **"Say what the table has left to do, not who hasn't done it"** keeps only what this document adds to _calm_'s bullet on singling anyone out, trimmed in the eighth review of #353, on 2026-12-10. **(house choice)**
