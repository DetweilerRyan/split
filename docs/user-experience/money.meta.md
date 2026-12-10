# Money: reasons and sources

Why [Money](money.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**.

## The document

- **The owner asked for research on Stripe, Monzo and Shopify "to make sure users trust and understand the money".** On 2026-12-10, in the coordinating session, the owner chose:
  - a `money.md` of its own, in [#345](https://github.com/DetweilerRyan/split/pull/345);
  - tax and service charge split in proportion to claims, as [#352](https://github.com/DetweilerRyan/split/issues/352);
  - the gaps filed as [#349](https://github.com/DetweilerRyan/split/issues/349) (reconciliation and unclaimed totals), [#350](https://github.com/DetweilerRyan/split/issues/350) (the per-person breakdown, and why a total changed) and [#351](https://github.com/DetweilerRyan/split/issues/351) (exchange rates).
- **The coordinating session read the sources.** This file summarises them from its research, without reading them again.
- **The rules are the coordinating session's,** from that research. The principles didn't change: every rule here applies _honest interface_, or another principle each section names.
- **How an amount is written belongs to [Wording](wording.md#money),** so the two documents don't repeat each other.

## Exact amounts

- **Whole minor units, and parts that add up exactly,** follow Stripe's [currencies](https://docs.stripe.com/currencies) documentation, which works in the smallest currency unit, and its [tax calculation](https://docs.stripe.com/tax/calculating), which rounds so line items add up. **(evidence)**
- **The code already does this,** checked on 2026-12-10: `src/domain/receipt/math.ts` works in minor units and allocates with the largest-remainder method, so the parts always sum to the whole.
- **A leftover that evens out** follows complaints on Monzo's community about uneven splits in shared tabs ([thread](https://community.monzo.com/t/uneven-splits-in-shared-tabs/147411)). **(anecdote)**
  - **The code's item split rotates** who gets a leftover cent, starting one further along for each item, so identical items even out.
  - **Its proportional split gives a tie's leftover to the lowest index,** so the tip's leftover cents always favour the people listed first. That's the known exception #349 fixes.
- **Exact minor units everywhere, percentages rounded** keeps every figure a person sees a real amount. **(house choice)**

## Tax, service and tip

- **Tax and service in proportion to claims** is how Splitwise's itemize and Tab split them, as press coverage describes. **(opinion)**, since it's from the press, not the products' documentation. The owner chose it on 2026-12-10, as #352.
- **Recording the agreed tip, never suggesting one,** follows Haggag and Paci's [study of default tips](https://www.aeaweb.org/articles?id=10.1257/app.6.3.1) (2014), on taxi riders' tips: higher suggested tips raised the average tip, and also the share of riders who tipped nothing. **(evidence)**, summarised from memory of the paper, not from the page. A Capterra survey on tipping fatigue points the same way. **(marketing)**, as a vendor's survey.
- **Never singling out a tip** is _calm_'s social norm, as [Wording](wording.md#people) applies it to people.

## Showing the working

- **Three depths** are a house rule. **(house choice)** Stripe's invoices and dashboards, which show amounts in column tables with the working beside them, are evidence that people check money this way. **(opinion)**
- **Rounding only in the breakdown** keeps the headline a plain amount, and the explanation where a person looks for one. **(house choice)**

## Adding up

- **One reconciliation line** follows Polaris's DataTable, whose summary row totals the columns ([DataTable README, 4.6.1](https://unpkg.com/@shopify/polaris@4.6.1/docs/components/DataTable/README.md)). **(evidence)**
- **Polaris's live pages redirect,** so they were read from that package mirror. Shopify's [price display guidelines](https://shopify.dev/themes/pricing-payments/price-display-ux-guidelines) add that "Cart and checkout totals should always use explicit currency formatting". **(evidence)**
- **The copied summary matching the line** keeps one truth in and out of the app, as _one shared table_ asks. **(house choice)**

## Exchange rates

- **A rate's source and date, and a bank's fee shown as the difference from the ECB rate,** follow Monzo, which explains the rate it charges and compares it with the ECB's ([ECB rates](https://monzo.com/ecb-rates), [Monzo's exchange rate](https://monzo.com/blog/2018/06/05/monzo-exchange-rate/)). **(evidence)** for what Monzo shows; how far it builds trust is Monzo's claim.
- **Wise's [hidden fees campaign](https://wise.com/gb/blog/hidden-fees-update)** argues that a fee hidden in a rate misleads. **(marketing)**
