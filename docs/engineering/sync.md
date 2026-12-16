# Sync

How the app reads and changes the room's shared Yjs document. [Code layout](code-layout.md) says where the code for each part goes.

## The room document

The document is a small star schema: two tables of rows, an order for each, a table of facts that point at both, and the receipt's one-row details.

| Shared type | Kind      | Holds                                                                                          |
| :---------- | :-------- | :--------------------------------------------------------------------------------------------- |
| `persons`   | `Y.Map`   | Each person's id to a `Y.Map` of their `name`, as they typed it                                |
| `joinOrder` | `Y.Array` | Each person's id, in the order they joined, kept after they're removed                         |
| `items`     | `Y.Map`   | Each item's id to a `Y.Map` of its `name`, `en` and `eur`                                      |
| `itemOrder` | `Y.Array` | Each item's id, in the receipt's order                                                         |
| `claims`    | `Y.Map`   | `<itemId>::<personId>` to `true` when the person claims the item                               |
| `meta`      | `Y.Map`   | The receipt's details, such as `title`, `total` and `currency`, `tipsRecorded`, and `exchange` |

A person's id is `urn:split:person:<uuid>`, made once, when they're added. `exchange` is one plain object, `{ base, currency, rate, date }`: the currency the receipt is shown in, the rate to it, the rate's day, and `base`, the receipt's currency the rate is from. `tipsRecorded` is `{ cardTipEur, cashTipEur }`, each `true` when the receipt gave that tip above 0. The server writes it as it makes the room.

Each business rule, and how the document keeps it:

| Rule                                                                               | How it's kept                                                                                                                                                                                                                        |
| :--------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every phone lists the people and items in the same order                           | `joinOrder` and `itemOrder` are `Y.Array`s, which every phone merges alike                                                                                                                                                           |
| Someone joining is listed after everyone their phone already lists                 | A join adds its id at the end of `joinOrder`. A join made without a connection can land before people who joined on other phones since that phone last heard the room, moving each of them later, with their colour and their number |
| A person's colour never changes once every phone has heard of them                 | Their colour is their place in `joinOrder`, wrapped after 7, and a removal leaves their id there                                                                                                                                     |
| No two people within seven places share a colour                                   | As above                                                                                                                                                                                                                             |
| Two people may share a name, and stay two people                                   | A person's id is random, never made from their name                                                                                                                                                                                  |
| Everyone after the first with a shared name is shown with a number                 | The number is worked out on read from places in `joinOrder`, never stored, so it goes once the name isn't shared                                                                                                                     |
| A renamed person stays the same person, with their claims and colour               | A rename writes over the `name` in their row, and nothing else: their id, their place in `joinOrder` and their claims stay                                                                                                           |
| Two renames of one person at once end with one name on every phone                 | `name` is one key in the person's `Y.Map`, which keeps one value for a key                                                                                                                                                           |
| A rename never brings back someone removed                                         | A rename writes only into a row that's there, so one made at the same moment as a removal is lost with the row                                                                                                                       |
| A removed person's claims never come back, nor pass to anyone                      | Removal deletes their row and their claims, and their id is never made again, so a claim made for them at the same moment is never read                                                                                              |
| The currency shown, its rate and the rate's day never mix two phones               | `exchange` is one plain object, always written whole, which Yjs keeps as one value                                                                                                                                                   |
| A rate is shown only beside the receipt currency it's from                         | `exchange` holds the receipt's currency its rate is from, and a rate from another currency than the receipt's now reads as none                                                                                                      |
| The items, prices, title, currency, total, tax and service charge never change     | The server writes them as it makes the room, and the domain has no change for them. Nothing stops a device writing to the document with code of its own                                                                              |
| A tip the receipt recorded never changes                                           | The domain's change for a tip writes nothing when `tipsRecorded` says the receipt recorded it. A room with no `tipsRecorded` recorded none                                                                                           |
| An id in an order with no row, or a claim on someone or something gone, is skipped | Only the ids in an order with a row are listed, and only their claims read                                                                                                                                                           |
| A row with no place in its order isn't listed                                      | Knowingly: a phone adds a row and its id together, in one transaction                                                                                                                                                                |

Test each rule the document's shape keeps with a property test that merges copies of a room changed on several phones at once. [Merge testing conventions](testing/merge-testing-conventions.md) say how to generate the phones and what to check. [Merge design](merge-design.md) says how to design merge rules of our own.

## Reading the document

Any peer in a room can write any value into its Yjs document, so the document is read like any other input from outside the program.

- **Get each of the document's maps as `getMap<unknown>`, and each array as `getArray<unknown>`,** as [types and schemas](types-and-schemas.md#checked-not-asserted) asks.
- **Check an entry with `instanceof Y.Map` before reading it as a map,** and skip one that isn't.
- **Read each Yjs map through a zod schema whose fields never fail,** with `schema.parse(map.toJSON())`. Each schema is `.readonly()`, as [types and schemas](types-and-schemas.md#readonly-by-default) asks.
- **Read a field that has a codec through that codec,** as [types and schemas' values with rules](types-and-schemas.md#values-with-rules) says.
- **Read a field with no codec through its fallback,** such as `storedTextSchema(fallback)` for text.
- **Give a key whose schema is `z.unknown()` `.optional()`,** before any `.transform()`. zod 4 otherwise makes the key required, and a map without it fails the whole parse.
- **Parse an id where an order lists it,** apart from any row's schema. A value that isn't an id is left out with a warning, once for each such value rather than on every read, and keeps its place, so the rest keep theirs.
- **Name a stored value in a message only in a way that can't throw,** such as quoting text and naming anything else by its kind. A peer can store a value `JSON.stringify` refuses, such as an object holding a bigint, and a read that throws breaks the room on every phone.
- **Never write a repaired value back** into the document. A repair written back races the other peers under last-writer-wins, and can erase what they wrote. Repair it in the snapshot only.

## Changing the document's shape

- **You may rename or remove a field, or change its encoding, without a migration.** Rooms and IndexedDB copies written before the change may then read as empty, unreadable or reset. Assume every peer runs the latest deploy.

## Writing the document

- **Write through the domain's change for it,** passing its decoded type, such as `setDetail(doc, 'voucherValue', amount)`. The change encodes it as [Codecs](types-and-schemas.md#codecs) says.
- **Store fields that must agree as one plain object under one key,** always written whole, such as `exchange`. Yjs keeps a plain object as one value, so two phones writing it at once never mix. A transaction doesn't do this: it groups delivery, not how a conflict resolves.
- **Write no value as `''` for text, and as 0 for a number whose 0 means none.**
- **Write no value as `''` for a number whose 0 is a value,** not none. Read it through `parsedFieldGenericSchema`, which reads `''` as empty.

## Changing this document

The reasons for these rules and the decisions behind them are in [sync.meta.md](sync.meta.md). Read it only when changing or questioning a rule here.
