# Money: reasons and sources

Why [Money](money.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

## The document

- **The owner asked for research on Stripe, Monzo and Shopify "to make sure users trust and understand the money".** On 2026-12-10, in the coordinating session, the owner chose:
  - a `money.md` of its own **(house choice)**;
  - tax and service charge split in proportion to claims **(house choice)**;
  - the gaps filed as issues: reconciliation and unclaimed totals, the per-person breakdown and why a total changed, and exchange rates. **(house choice)**
- **The coordinating session read the sources.** This file summarises them from its research, without reading them again. **(house choice)**
- **The rules are the coordinating session's,** from that research. The principles didn't change: every rule here applies _honest interface_, or another principle each section names. **(house choice)**
- **How an amount is written belongs to [Wording](wording.md#money),** so the two documents don't repeat each other. **(house choice)**

## Exact amounts

- **Whole minor units, and parts that add up exactly,** follow Stripe's [currencies](https://docs.stripe.com/currencies) documentation, which works in the smallest currency unit, and its [tax calculation](https://docs.stripe.com/tax/calculating), which rounds so line items add up. **(evidence)**
- **On 2026-12-10, the code already worked this way.** **(evidence)** checked in the code that day: it worked in minor units and allocated with the largest-remainder method.
- **A leftover that evens out** follows complaints on Monzo's community about uneven splits in shared tabs ([thread](https://community.monzo.com/t/uneven-splits-in-shared-tabs/147411)). **(anecdote)**
  - **(evidence)** checked in the code on 2026-12-10: the item split rotated who got a leftover cent, but the tip's split didn't.
- **Whole minor units of the amount's currency, rounding only where a split or a conversion makes a fraction, and percentages rounded for display** replaced "keep exact minor units everywhere; round only percentages" in the sixth review of #353, on 2026-12-10. A conversion makes fractions too, which the old wording didn't allow for. The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**

## Tax, service charge and tip

- **Tax and service in proportion to claims** is how Splitwise's Itemize splits them, as [Digital Trends](https://www.digitaltrends.com/phones/splitwise-now-lets-you-calculate-everyones-share-of-a-restaurant-bill-including-tax-and-tip/) reports: it "can divide tax and tip proportionally". **(opinion)**, since it's from the press, not the product's documentation. The article covers tax and tip; splitting service the same way is a **(house choice)**. Tab is said to split them the same way, but no source was found for it: unverified. The owner chose it on 2026-12-10.
- **Recording the agreed tip** follows Haggag and Paci's [study of default tips](https://www.aeaweb.org/articles?id=10.1257/app.6.3.1) (2014), on New York City taxi rides. Its main finding is that default tip suggestions raise tips: they "have a large impact on tip amounts". It also warns of a cost of setting them too high: "a higher proportion of customers opt to leave no credit card tip when presented with the higher suggested amounts". **(evidence)** for the second quote, checked against the AEA abstract on 2026-12-10. The first is from memory, unverified: the page was down when rechecked.
- **Never suggesting a tip at all** goes further than the study, which found that suggestions raise tips, and warned only against high ones. It's chosen so the app never pushes a tip on the table. **(house choice)**
- **A Capterra survey on [tipping fatigue](https://www.capterra.com/resources/tip-fatigue/)** points the same way. **(marketing)**, as a vendor's survey. The page refused automated fetches on 2026-12-10, so it wasn't read again.
- **Never singling out a tip** is _calm_'s social norm, as [Wording](wording.md#people) applies it to people. **(house choice)**
- **A person's proportional part of the tip isn't singling out, wherever it shows.** It follows from the split, so it shows nothing the table chose about one person. The coordinating session exempted the person's own breakdown in the third review of #353, on 2026-12-10. The ninth review widened it to wherever it shows. **(house choice)**
- **Superseded: "Never show a tip as one person's choice"** applied the singling-out invariant to tips, from the eleventh review of #353, on 2026-12-10. A person's proportional part is the split's, not their choice, so it shows wherever it belongs. **(house choice)**
- **A leftover unit is never allocated at random,** since every phone must compute the same split. That hard technical fact is why "Never" stays. **(house choice)**
  - Giving it to the same person became "avoid" in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says.
  - The sixteenth review merged it into the evening-out rule as "not to the same person every time".
- **Both tip rules now live in _calm_'s singling-out invariant,** which says the split's own figures aren't singling out. The section links to it instead, from the thirteenth review of #353, on 2026-12-10. **(house choice)**
- **Tax, service charge and tip split across the people who've claimed, and unclaimed only while nobody has,** state directly what "as the tip is split" pointed to. It follows the earlier decisions to split tax and service like the tip, and the tip's fallback. The fallback's details stay with that feature's issue. The coordinating session's call in the fourteenth review of #353, on 2026-12-10. **(house choice)**
- **A printed line for tax already in item prices is information,** left out of the bill, the split and the check against the printed total, since counting it would charge it twice. The coordinating session's call in the eighteenth review of #353, on 2026-12-10. **(house choice)**
- **Tax already in item prices isn't split again,** moved from the glossary's tax row into a rule. Money also points to the glossary for its terms. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**
- **Splitting by items priced above zero** extends the owner's "gross charges" decision for tips on 2026-12-09 ([#295](https://github.com/DetweilerRyan/split/issues/295)) to tax and service charge. A discount then can't break the split. The coordinating session's call in the fifteenth review of #353, on 2026-12-10. **(house choice)**
- **The tip is recorded as the amount paid, with no preset buttons,** since preset percentages suggest a tip, which _calm_'s invariant rules out. The coordinating session's call in the fourteenth review of #353, on 2026-12-10. **(house choice)**
- **The unclaimed figure counts unclaimed items, with no separate mention of discounts,** since Wording's glossary makes a discount an item. Same review. **(house choice)**

## Showing the working

- **Three depths** are a house rule. **(house choice)** Stripe's [invoices](https://docs.stripe.com/invoicing) and dashboards, which show amounts in column tables with the working beside them, suggest that people check money this way. **(opinion)**
- **Rounding in the breakdown, preferably off the at-a-glance figure,** keeps that figure plain, and the explanation where a person looks for one. **(house choice)**
- **Any fraction for a shared item** was added in the first review of #353, on 2026-12-10, since an item can be split three ways. **(house choice)**
- **A rounding line in the currency of the amount it adjusts** is the coordinating session's call in the second review of #353, on 2026-12-10, replacing "the breakdown's currency": a converted breakdown holds amounts in both currencies. **(house choice)**

## Adding up

- **One reconciliation line** follows Polaris's DataTable, whose summary row totals the columns ([DataTable README, 4.6.1](https://unpkg.com/@shopify/polaris@4.6.1/docs/components/DataTable/README.md)). **(evidence)**
- **Polaris's live pages redirect,** so they were read from that package mirror. Shopify's [price display guidelines](https://shopify.dev/themes/pricing-payments/price-display-ux-guidelines) add that "Cart and checkout totals should always use explicit currency formatting". **(evidence)**
- **The reconciliation line's currency moved to the reconciliation issue.** The third review of #353 had set it in the receipt's currency, with the converted total beside it. After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)**
- **The line is flagged, showing both figures, when the items don't add up to the printed receipt total, or an amount can't be read.** The coordinating session's call in the seventh review of #353, on 2026-12-10, given both figures in the ninth review of #353, on 2026-12-10. The tenth review of #353, on 2026-12-10 added tax and service charge, since they're split separately from items. What everyone owes plus what's unclaimed always adds up to the bill, so only the receipt's own figures can disagree. **(house choice)**
- **The copied summary matching the line** keeps one truth in and out of the app, as _one shared table_ asks. **(house choice)**

## States

- **Unclaimed counting everything, unreadable amounts marked in every total, and estimated until a bank charge** came with this document on 2026-12-10, from the owner's research request on money. **(house choice)**
- **They moved here from [Feedback and states](feedback-and-states.md#states)** in the post-merge review of 2026-12-10, so each money rule has one owner. Wording keeps only how "estimated" is written. **(house choice)**

## Exchange rates

- **A rate's source and date, and a bank's fee shown as the difference from the ECB rate,** follow a regulation Monzo's [ECB rates](https://monzo.com/ecb-rates) page describes: "All banks are required to show you the ECB rate and how the exchange rate you get compares to this". **(evidence)** for the requirement, as Monzo states it. Monzo's [exchange rate](https://monzo.com/blog/2018/06/05/monzo-exchange-rate/) post explains the rate it charges, but makes no ECB comparison.
- **Wise's [hidden fees campaign](https://wise.com/gb/blog/hidden-fees-update)** argues that a fee hidden in a rate misleads. **(marketing)**
