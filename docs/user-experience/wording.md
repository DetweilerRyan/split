# Wording

The words a person reads or hears on screen: labels, headings, messages and accessible names. Each section applies the [design principles](design-principles.md) it names. Names in code follow [Naming](../engineering/naming.md), whose [domain states](../engineering/naming.md#a-domain-states-name) use these words too.

## Terms

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Use the glossary's term for each concept,** on every screen and in every accessible name.
- **Add a concept's term here before using it on screen,** when the glossary has none.
- **Never use "share" for what someone owes.**

| Term            | Means                                                                                                                                       | Not                               |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------- |
| room            | The shared page itself                                                                                                                      | session, lobby, document          |
| joining screen  | The screen a room link opens the first time on this phone, where a person says who they are                                                 | pre-join screen, identity picker  |
| remembered name | The one name this phone keeps, when the person ticks "Remember my name on this phone", to offer on a receipt it hasn't joined; never shared | saved name, default name, profile |
| receipt         | The paper slip the table was given, and its items                                                                                           | order, invoice                    |
| receipt total   | The total printed on the receipt                                                                                                            | subtotal                          |
| bill            | Everything the table pays: the receipt's items, tax and service charge, plus the tip                                                        | check, tab                        |
| item            | A line on the receipt a person can claim; tax and service charge aren't items                                                               | entry, product                    |
| discount        | A receipt line that lowers the bill; an item with a negative amount                                                                         |                                   |
| service charge  | A charge the receipt adds for service, such as a printed gratuity or service line                                                           | service fee, cover                |
| tax             | What the receipt adds on top of its items                                                                                                   |                                   |
| tip             | The card and cash tips together                                                                                                             | gratuity                          |
| breakdown       | One person's items, their part of tax, service charge and tip, any rounding and the rate, when an amount is converted                       | details, itemisation              |
| claim           | Marking an item as one you had                                                                                                              | select, assign                    |
| owes            | What one person pays for their items, tax, service charge and tip, with any rounding                                                        | share, portion                    |
| Share (verb)    | Send the room link                                                                                                                          |                                   |
| person          | Someone at the table, named in the room                                                                                                     | user, participant, member         |
| the table       | Everyone splitting the bill                                                                                                                 | group, party                      |
| phone           | A device that has the room open                                                                                                             | device, client, peer              |
| opening         | This phone is getting the room ready, before it's in touch                                                                                  | connecting, loading               |
| online          | This phone is in touch with the room                                                                                                        | connected                         |
| reconnecting    | This phone lost touch with the room and is getting it back                                                                                  | retrying                          |
| offline         | This phone isn't in touch, and keeps its changes until it is                                                                                | disconnected                      |
| rounding        | The minor unit a split or a conversion moved so the parts add up; a receipt's cash-rounding line is an item                                 | adjustment, remainder             |
| rate            | How much of one currency one unit of another buys                                                                                           | conversion, FX                    |
| bank charge     | What a card was actually charged, in its own currency                                                                                       | settlement, transaction           |
| unclaimed       | On the bill, but in nobody's total yet                                                                                                      | unassigned, orphaned              |
| can't read      | A value the room holds that isn't a valid amount                                                                                            | invalid, malformed, error         |

## Style

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Write as a friend at the table would say it.**
- **Use sentence case** for headings, buttons and labels.
- **Put the key word first,** such as "Tip: €8.00" rather than "You've added a tip of €8.00".

## Messages

Serves [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Keep the text when a field refuses what was typed.**
- **Say why beside the field.**
- **Give what happened and what to do as two short sentences,** such as "This photo is too dark to read. Take it again in better light."

## Money

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_Plain words_](design-principles.md#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers).

- **Show the currency code beside an amount whenever the room shows more than one currency,** such as "EUR 84.00".
- **Place the minus sign where the viewer's locale puts it.**
- **Show every amount with its ISO 4217 minor digits:** none for JPY, two for EUR, three for KWD.
- **Right-align amounts,** in the tabular figures [Layout and motion](layout-and-motion.md#animation) asks for.
- **Write a rate one way,** such as "1 EUR = 1.0832 USD".
- **Spell out "estimated".**
- **Name what an amount is,** such as "What everyone owes", not "Amount summary".
- **Work out, round and explain amounts** as [Money](money.md) says.

## People

Serves [_Calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout) and [its invariants](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout).

- **Say what the table has left to do, not who hasn't done it,** such as "3 items still unclaimed", not "Priya hasn't paid".

## Changing this document

The reasons for these rules and the decisions behind them are in [wording.meta.md](wording.meta.md). Read it only when changing or questioning a rule here.
