# Money

How the room works out, shows and explains what each person owes, so the table can trust it. Each section applies the [design principles](design-principles.md) it names. How an amount is written, such as its currency and its digits, is in [Wording](wording.md#money). Item, discount, tax, service charge, bill and rounding mean what [Wording's glossary](wording.md#terms) says.

## Exact amounts

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [its invariant](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Work in whole minor units of the amount's currency.**
- **Round to a whole minor unit only where a split or a conversion makes a fraction.**
- **Allocate so the parts add up exactly to the whole.**
- **Give a leftover minor unit by a rule that evens out over the bill, not to the same person every time.**
- **Never allocate a leftover minor unit at random.**
- **Round a percentage for display.**

## Tax, service charge and tip

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works), [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [its invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) on tips and singling out.

- **Split tax, service charge and tip in proportion to the amount each person claimed, counting only items priced above zero.**
- **Treat a printed line for tax already included in item prices as information.**
- **Leave it out of the bill, the split and the check against the printed total.**
- **Count tax, service charge and tip in the unclaimed figure only while nobody has claimed an item priced above zero.**
- **Record the tip that was paid, as an amount.**
- **Offer no preset tip buttons,** such as percentages to pick from.

## Showing the working

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it).

- **Show the working at three depths:**
  - **at a glance,** what each person owes;
  - **one tap on a person,** their breakdown:
    - their items, with the fraction for a shared one, such as ½ or ⅓;
    - their part of tax, service charge and tip, and how it was worked out;
    - any rounding;
    - the rate, when an amount is converted;
  - **for the table,** the reconciliation [below](#adding-up).
- **Show rounding in a person's breakdown,** as the minor unit it moved, such as "+€0.01 rounding".
- **Prefer leaving the rounding line off the at-a-glance figure.**
- **Write a rounding line in the currency of the amount it adjusts.**

## Adding up

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) with [its invariant](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works), and [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Reconcile in one visible line,** such as "Everyone owes €84.00 + unclaimed €6.50 = bill €90.50".
- **Flag the line when the items, tax and service charge don't add up to the printed receipt total, or an amount can't be read.**
- **When the receipt's figures disagree, show the sum of the items, tax and service charge beside the printed total.**
- **Make any summary a person copies or shares match the line.**

## States

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Count every item nobody has claimed in the unclaimed figure.**
- **Mark an amount that can't be read wherever it feeds a total,** each claimer's total included.
- **Mark a converted total as estimated until a bank charge fixes the rate.**

## Exchange rates

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show a rate with its source and date,** like "ECB rate, 30 Nov", "from your bank charge, 2 Dec" or "set by hand, 1 Dec".
- **Say that a rate from a bank charge includes the bank's fees.**
- **Show the difference from the ECB rate as the bank's fee,** when it's known.

## Changing this document

The reasons for these rules, their sources and the decisions behind them are in [money.meta.md](money.meta.md). Read it only when changing or questioning a rule here.
