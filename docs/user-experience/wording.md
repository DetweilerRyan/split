# Wording

The words a person reads or hears on screen: labels, headings, messages and accessible names. Each section applies the [design principles](design-principles.md) it names. Names in code follow [Naming](../engineering/naming.md), whose [domain states](../engineering/naming.md#a-domain-states-name) use these words too.

## Terms

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Use the glossary's term for each concept,** on every screen and in every accessible name.
- **Add a concept's term here before using it on screen,** when the glossary has none.
- **Never use "share" for what someone owes.**

| Term           | Means                                                                                                       | Not                              |
| :------------- | :---------------------------------------------------------------------------------------------------------- | :------------------------------- |
| room           | The shared page itself                                                                                      | session, lobby, document         |
| joining screen | The screen a room link opens the first time on this phone, where a person says who they are                 | pre-join screen, identity picker |
| receipt        | The paper slip the table was given, and its items                                                           | order, invoice                   |
| receipt total  | The total printed on the receipt                                                                            | subtotal, amount                 |
| bill           | Everything the table pays: the receipt's items, tax and service charge, plus tips                           | check, tab                       |
| item           | A line on the receipt a person can claim; tax and service charge aren't items                               | entry, product                   |
| claim          | Marking an item as one you had                                                                              | select, assign                   |
| owes           | What one person pays for their items, tax, service charge and tip                                           | share, portion                   |
| Share (verb)   | Send the room link                                                                                          |                                  |
| person         | Someone at the table, named in the room                                                                     | user, participant, member        |
| the table      | Everyone splitting the bill                                                                                 | group, party                     |
| phone          | A device that has the room open                                                                             | device, client, peer             |
| opening        | This phone is opening the room, before it's in touch                                                        | connecting, loading              |
| online         | This phone is in touch with the room                                                                        | connected                        |
| reconnecting   | This phone lost touch with the room and is getting it back                                                  | retrying                         |
| offline        | This phone isn't in touch, and keeps its changes until it is                                                | disconnected                     |
| rounding       | The minor unit a split or a conversion moved so the parts add up; a receipt's cash-rounding line is an item | adjustment, remainder            |
| rate           | How much of one currency one unit of another buys                                                           | conversion, FX                   |
| bank charge    | What a card was actually charged, in its own currency                                                       | settlement, transaction          |
| unclaimed      | On the bill, but in nobody's total yet                                                                      | unassigned, orphaned             |
| can't read     | A value the room holds that isn't a valid amount                                                            | invalid, malformed, error        |

## Style

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Write as a friend at the table would say it.**
- **Use sentence case** for headings, buttons and labels.
- **Put the key word first,** such as "Tip: 10%" rather than "You've chosen a 10% tip".

## Messages

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Keep the text when a field refuses what was typed.**
- **Say why beside the field.**
- **Give what happened and what to do as two short sentences,** such as "This photo is too dark to read. Take it again in better light."

## Money

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Show the currency code beside an amount whenever the room shows more than one currency,** such as "EUR 84.00".
- **Always show it on a converted total.**
- **Use the bare symbol only when the room shows one currency.**
- **Let `Intl.NumberFormat` place the sign.**
- **Show every amount with all of its currency's minor digits:** none for JPY, two for EUR, three for KWD.
- **Right-align amounts,** in the tabular figures [Layout and motion](layout-and-motion.md#animation) asks for.
- **Write a rate one way,** such as "1 EUR = 1.0832 USD".
- **Spell out "estimated".**
- **Name what an amount is,** such as "What everyone owes", not "Amount summary".
- **Work out, round and explain amounts** as [Money](money.md) says.

## People

Serves [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [its invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).

- **Say what the table has left to do, not who hasn't done it,** such as "3 drinks still to settle", not "Priya hasn't paid".

## Known exceptions

- **The identity dialog's name field has the accessible name "Participant name"** (`IdentityModal.tsx`), not a word from the glossary. [#344](https://github.com/DetweilerRyan/split/issues/344) renames it.
- **A refused name shows its message in a toast, not beside the field** (`useIdentity.ts`). The field also clears what was typed (`IdentityModal.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) moves the message beside the field and keeps the text.
- **An empty per-person list announces "No participants yet."** (`ParticipantCards.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) rewords it.
- **Share's accessible name says "Connecting" or "Connected"** (`whoIsHereDisplay.ts`), not "opening" or "online". [#344](https://github.com/DetweilerRyan/split/issues/344) rewords them.
- **The identity dialog's eyebrow reads "Live P2P session"** (`IdentityModal.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) rewords it.
- **The page title reads "SplitSmart P2P — Live Euro & USD Receipt Splitter"** (`app/layout.tsx`), jargon not in sentence case. [#344](https://github.com/DetweilerRyan/split/issues/344) rewords it.
- **The summary says "Items subtotal" and "Exchange rate"** (`ReceiptSummary.tsx`), and the item list "line items" (`ItemList.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) rewords them.
- **Two close buttons are named "Close identity picker" and "Close share dialog"** (`IdentityModal.tsx`, `ShareModal.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) renames them in table talk.
- **The receipt editor's "Convert shares to" label uses "share" for what people owe** (`EditReceiptDrawer.tsx`). [#344](https://github.com/DetweilerRyan/split/issues/344) renames it.
- **Amounts show only the locale's symbol, even when two currencies show** (`ParticipantCards.tsx`, `ReceiptSummary.tsx`). [#346](https://github.com/DetweilerRyan/split/issues/346) adds the codes.
- **The per-person heading reads "Per-person totals"** (`ParticipantCards.tsx`). [#350](https://github.com/DetweilerRyan/split/issues/350) renames it.
- **An estimated converted total reads "est."** (`ParticipantCards.tsx`). [#351](https://github.com/DetweilerRyan/split/issues/351) spells it out.
- **The rate is written two ways.** It reads "1 EUR = 1.0832 USD" under the totals (`ParticipantCards.tsx`). The summary reads "1.0832 USD / EUR" (`ReceiptSummary.tsx`). [#351](https://github.com/DetweilerRyan/split/issues/351) makes them one.

## Changing this document

The reasons for these rules and the decisions behind them are in [wording.meta.md](wording.meta.md). Read it only when changing or questioning a rule here.
