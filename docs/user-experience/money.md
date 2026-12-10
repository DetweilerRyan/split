# Money

How the room works out, shows and explains what each person owes, so the table can trust it. Each section applies the [design principles](design-principles.md) it names. How an amount is written, such as its currency and its digits, is in [Wording](wording.md#money).

## Exact amounts

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [its invariant](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Work in whole minor units of the amount's currency.**
- **Round to a whole minor unit only where a split or a conversion makes a fraction,** and allocate it as below.
- **Allocate so the parts add up exactly to the whole.**
- **Give a leftover minor unit by a rule that evens out over the bill.**
- **Avoid giving a leftover minor unit to the same person every time.**
- **Never allocate a leftover minor unit at random,** since every phone must compute the same split.
- **Round a percentage for display.**

## Tax, service charge and tip

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works), [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [its invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) on tips and singling out.

- **Split tax and service charge in proportion to what each person claimed,** as the tip is split. They aren't items to claim.
- **Record the tip the table agreed.**

## Showing the working

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Just in time_](design-principles.md#4-just-in-time-put-each-action-where-and-when-the-job-needs-it).

- **Show the working at three depths:**
  - **at a glance,** what each person owes;
  - **one tap on a person,** their breakdown:
    - their items, with the fraction for a shared one, such as ½ or ⅓;
    - their part of tax, service charge and tip, and how it was worked out;
    - any rounding;
    - the rate;
  - **for the table,** the reconciliation [below](#adding-up).
- **Show rounding in a person's breakdown,** as the minor unit it moved, such as "+€0.01 rounding".
- **Prefer keeping it off the headline total.**
- **Write a rounding line in the currency of the amount it adjusts.**

## Adding up

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) with [its invariant](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works), and [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Reconcile in one visible line,** such as "Everyone owes €84.00 + unclaimed €6.50 = bill €90.50".
- **Flag the line when the items, tax and service charge don't add up to the printed receipt total, or an amount can't be read.**
- **When the receipt's figures disagree, show both.**
- **Make the copied summary match the line.**

## States

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Count in the unclaimed figure every amount that isn't in anyone's total,** discounts and an unclaimed tip included.
- **Mark an amount that can't be read wherever it feeds a total,** each claimer's total included.
- **Mark a converted total as estimated until a bank charge fixes the rate.**

## Exchange rates

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show a rate with its source and its date,** such as "ECB rate, 30 Nov" or "from your bank charge".
- **Say that a rate from a bank charge includes the bank's fees.**
- **Show the difference from the ECB rate as the bank's fee,** when it's known.

## Known exceptions

- **When remainders tie, the tip's leftover cents go to the people listed first.** [#349](https://github.com/DetweilerRyan/split/issues/349) makes them even out.
- **Tax and service charge are items to claim today.** [#352](https://github.com/DetweilerRyan/split/issues/352) splits them in proportion to claims.
- **A person's breakdown doesn't show their items, their parts of tax and service charge, rounding or the rate.** [#350](https://github.com/DetweilerRyan/split/issues/350) adds it. The tax and service charge part comes after [#352](https://github.com/DetweilerRyan/split/issues/352).
- **There's no reconciliation line.** [#349](https://github.com/DetweilerRyan/split/issues/349) adds it.
- **The copied summary lists each person's items and the total, but leaves out the unclaimed money** (`exportText.ts`). [#349](https://github.com/DetweilerRyan/split/issues/349) adds it.
- **The unclaimed figure leaves out an unclaimed discount, and an unreadable item isn't marked in each claimer's total.** [#349](https://github.com/DetweilerRyan/split/issues/349) fixes both.
- **A stored rate shows its date but not its source; a bank-charge rate shows neither its date nor the bank's fee.** [#351](https://github.com/DetweilerRyan/split/issues/351) adds them.

## Changing this document

The reasons for these rules, their sources and the decisions behind them are in [money.meta.md](money.meta.md). Read it only when changing or questioning a rule here.
