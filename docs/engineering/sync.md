# Sync

How the app reads and changes the room's shared Yjs document, in `src/sync/`. The schemas for its fields are in `src/domain/receipt/roomSnapshot.ts`. `src/sync/receiptStore.ts` holds the document's layout, and reads and writes the document.

## Reading the document

Any peer in a room can write any value into its Yjs document, so the document is read like any other input from outside the program.

- **Get each of the document's maps as `getMap<unknown>`,** as [types and schemas](types-and-schemas.md#checked-not-asserted) asks.
- **Check an entry with `instanceof Y.Map` before reading it as a map,** and skip one that isn't.
- **Read each Yjs map through a zod schema whose fields never fail,** with `schema.parse(map.toJSON())`. Each schema is `.readonly()`, as [types and schemas](types-and-schemas.md#readonly-by-default) asks.
- **Read a field that has a codec through that codec,** as [types and schemas' values with rules](types-and-schemas.md#values-with-rules) says.
- **Read a field with no codec through its fallback,** with `storedTextSchema(fallback)` for text and `numberOrZeroSchema` for a number.
- **Give a key whose schema is `z.unknown()` `.optional()`,** before any `.transform()`. zod 4 otherwise makes the key required, and a map without it fails the whole parse.
- **Parse an id on its own,** apart from the map's schema. Its fallback is the map's key, and a malformed one is left out with a warning.
- **Never write a repaired value back** into the document. A repair written back races the other peers under last-writer-wins, and can erase what they wrote. Repair it in the snapshot only.

## Changing the document's shape

- **You may rename or remove a field, or change its encoding, without a migration.** Rooms and IndexedDB copies written before the change may then read as empty, unreadable or reset. Assume every peer runs the latest deploy.

## Writing the document

- **Write a field through the store's method for it,** passing its decoded type, such as `setMeta('voucherValue', amount)`. The method encodes it as [Codecs](types-and-schemas.md#codecs) says.
- **Write no value as `''` for text, and as 0 for a number whose 0 means none.**
- **Write no value as `''` for a number whose 0 is a value,** not none. Read it through `parsedFieldGenericSchema`, which reads `''` as empty.

## A room's ID

A room's ID, `RoomId` in `src/domain/room/roomId.ts`, is a working link: whoever has it can open the room.

- **A room ID may appear in an error's message while errors stay in the person's browser.**
- **Before a future change sends errors or logs to a server, log service or error tracker, mask or drop room IDs in them.**

## Changing this document

The reasons for these rules and the decisions behind them are in [sync.meta.md](sync.meta.md). Read it only when changing or questioning a rule here.
