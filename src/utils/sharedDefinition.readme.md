# Shared definition

[`sharedDefinition.ts`](sharedDefinition.ts) describes what a [shared document](sharedDocument.readme.md) holds, once, from small parts, as zod describes a value. Reading a copy through a description gives typed values that need no further check, and the same object for whatever didn't change.

It only reads. Change a document with `record`, as [the shared document](sharedDocument.readme.md#how-to-use-it) says.

## Describing a document

```ts
import * as shared from '@/utils/sharedDefinition';

const person = shared.row({
  id: participantIdSchema,
  given: { colour: shared.value(colourSchema, { resolve: shared.either, fallback: 0 }) },
  values: { name: shared.value(nameSchema, { resolve: shared.either, fallback: 'Friend' }) },
});

const room = shared.document({
  values: { title: shared.value(titleSchema, { resolve: shared.either, fallback: 'Receipt' }) },
  tables: { people: person, items: item },
  links: {
    claims: shared.link('items', 'people', z.boolean(), {
      resolve: (claims) => claims.some(Boolean),
      fallback: false,
    }),
  },
});

type Room = shared.InferShown<typeof room>;
```

- **Use the names the document's writes use:** a table's name, a value's, a link's. Nothing checks that a description and the writes agree, so a test should write and read each one.
- **Give every value a schema, a `resolve` and a `fallback`.** None has a default.
- **Give a row's `id` the schema of that table's ids.** A row whose id fails it isn't shown, and a link takes only ids of its own two tables.
- **Don't write the types.** `InferShown` gives what a description shows, and a misspelt name fails the type check.

## How a value resolves

`resolve` chooses which to show of the writes that phones made without hearing each other. Most values hold one write, which it's still given.

- **It gets only writes that pass the schema,** at least one, in an order every copy shares. The order says nothing of which was written first, since none was.
- **Return the same answer for the same values.** Read nothing else: no clock, no random number, no other value.
- **Use `shared.either` where any of them will do.** It gives the one from the phone whose id sorts last, which is no better than chance.
- **Write your own where one answer is right:** the larger, the longer, true if any is.

Resolving changes what's shown and never what's stored. Every write stays until a phone that has heard them all writes again.

## A value that fails its schema

It's never shown, and it stays stored. `fallback` shows when no write passes the schema, and when the value was never written. A schema that turns a bad value into a good one, as `.catch()` does, passes it, so the fallback then only covers a value never written.

## Reading

```ts
const read = room.reader(); // one for each open room, kept while it's open
const shown = read(copy); // shown.values.title, shown.tables.people, shown.links.claims(item, person)
```

- **Make one reader for each open room,** and give it each copy the room comes to.
- **Compare by identity to tell what changed.** Read the same copy twice and the result is the same object. After a change, each of these is the same object as before unless what it shows differs: `values`, `tables`, each table's list, each row.
- **A link is read when it's asked for,** so `links` is new for each copy. A link's value is still checked and resolved once.
- **Don't change what a reader gives.** Every reader of a description shares what a stored row shows.

## What it doesn't do yet

[#470](https://github.com/DetweilerRyan/split/issues/470) tracks each:

- **Actions.** A description doesn't say what may be written, so nothing ties a write's names to it.
- **Values worked out from others,** such as "Bob 2", or a price read in the room's currency.
- **The receipt room.** [`sharedRoom.ts`](../domain/room/sharedRoom.readme.md) still reads through `readCopy`.

## Changing this document

The reasons for these rules are in [sharedDefinition.meta.md](sharedDefinition.meta.md). Read it only when changing or questioning a rule here.
