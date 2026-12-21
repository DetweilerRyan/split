# Shared definition

[`sharedDefinition.ts`](sharedDefinition.ts) describes what a [shared document](sharedDocument.readme.md) holds, once, from small parts, as zod describes a value. A description gives three things:

- **typed reads** that need no further check, with the same object for whatever didn't change;
- **actions,** the only way to change the document, each beside the part it changes;
- **a `show` step** for what's worked out from more than one value.

[`sharedRoom.ts`](../domain/room/sharedRoom.readme.md) is built this way.

## Describing a document

```ts
import { document, either, link, row, value } from '@/utils/sharedDefinition';

const person = row({
  id: participantIdSchema,
  given: { colour: value(colourSchema, { resolve: either, fallback: 0 }) },
  values: { name: value(nameSchema, { resolve: either, fallback: 'Friend' }) },
  actions: (one) => ({
    rename: (name: string) => (name.trim() === '' ? null : one.set({ name: name.trim() })),
    remove: () => one.remove(),
  }),
});

const room = document({
  values: { title: value(titleSchema, { resolve: either, fallback: 'Receipt' }) },
  tables: { people: person, items: item },
  links: {
    claims: link('items', 'people', z.boolean(), {
      resolve: (claims) => claims.some(Boolean),
      fallback: false,
    }),
  },
  actions: (doc) => ({
    claim: (item: ItemId, by: ParticipantId) => [doc.links.claims(item, by, true)],
  }),
});
```

- **Give every value a schema, a `resolve` and a `fallback`.** None has a default.
- **Give a row's `id` the schema of that table's ids.** A row whose id fails it isn't shown, and a link or an action takes only ids of its own tables.
- **Don't write the types.** `InferShown<typeof room>` gives what a description shows. A misspelt name fails the type check in a read, and in a write given as a literal, `one.set({ naem })`. A write built elsewhere and passed in isn't checked for extra names.
- **Write a merge test beside the module,** as [Merge tests](../../docs/engineering/testing/merge-testing.md) says. `npm run lint` fails without one.

## How a value resolves

`resolve` chooses which to show of the writes that phones made without hearing each other. Most values hold one write, which it's still given.

- **It gets only writes that pass the schema,** at least one, in an order every copy shares. The order says nothing of which was written first, since none was.
- **Return the same answer for the same values.** Read nothing else: no clock, no random number, no other value.
- **Use `either` where any of them will do.** It gives the one from the phone whose id sorts last, which is no better than chance.
- **Write your own where one answer is right:** the larger, the longer, true if any is.

Resolving changes what's shown and never what's stored. Every write stays until a phone that has heard them all writes again.

## A value that fails its schema

It's never shown, and it stays stored. `fallback` shows when no write passes the schema, and when the value was never written. A schema that turns a bad value into a good one, as `.catch()` does, passes it, so the fallback then only covers a value never written.

## Actions

Change a document through its actions. Put each on the part it changes. `record` stays: actions are made of it, and tests use it.

```ts
const after = room.rows.people(copy, phoneId, bob).rename('Robert'); // a row's
const claimed = room.act(copy, phoneId).claim(fries, bob); // the document's
```

- **A row's action gives one write to that row, or `null` to refuse.** It gets the row: `one.set({ … })` and `one.remove()`.
- **A document's action gives a list of writes, or `null`.** It gets the document:
  - `doc.shown`, what the copy shows now;
  - `doc.set({ … })`, for the document's own values;
  - `doc.tables.<table>.add(id, given, values)` and `.row(id)`;
  - `doc.links.<link>(from, to, value)`.
- **A call gives the copy after, or `null` with nothing changed,** when the action refused or the copy didn't take a write, such as one to a row that's gone.
- **Every write of one action happens together,** or none does.
- **Describe a value with a schema that reads what it's written as.** A write takes the type the schema gives and stores it as it is. With a schema that transforms, such as text to a number, what's written wouldn't read back.
- **Treat an action's check as a courtesy to the person, not a rule the data keeps.** Two phones can each pass a check and merge into something neither would allow, and a phone on another version checks differently. What holds after a merge is each value's schema and fallback.
- **Copies send what an action wrote, never the action.** So an action can read anything, and needn't give the same writes twice.

## Reading

```ts
const read = room.reader(); // one for each open room, kept while it's open
const shown = read(copy); // shown.values.title, shown.tables.people, shown.links.claims(item, person)
```

- **Make one reader for each open room,** and give it each copy the room comes to.
- **Compare by identity to tell what changed.** Read the same copy twice and the result is the same object. After a change, each of these is the same object as before unless what it shows differs: `values`, `tables`, each table's list, each row, and each list or plain object inside a value.
- **That holds however the copy was made:** by an edit, a change from another phone, a whole state, or a copy loaded from storage. A reader compares what a new stored row shows with what it gave before.
- **A date, a time or a URL that's the same one is kept,** as a shared document holds them: any `Temporal` type, or a `URL`. One that's a link's value isn't: it's a new one after a merge or a load, as any object on a link is.
- **Any other value that isn't a plain list or a plain object,** such as a `Map`, is compared by identity alone, so one a `show` step makes is new on every change. Plain means made by a literal, JSON or a schema: no class, no getter, and nothing but its items or its own listed keys.
- **A link is read when it's asked for,** so `links` is new for each copy. A link's value is checked and resolved once for each stored copy of it, so one that's a list or an object is a new one after a merge or a load.
- **What a reader gives can't be changed.** Every list and plain object in it is frozen, at any depth, since every reader of a description shares what a stored row shows. A change throws. Only a value that isn't plain, such as a `URL`, is left as it is. A `URL` is lent, not the copy's own, so changing one reaches no copy. Every reader of the description shows the changed one, though, so don't.
- **A value a schema passes through as it is, is frozen where the copy holds it:** one described with `z.unknown()` or `z.any()`, or inside such a part. A copy is never changed in place, so the engine doesn't notice. Whoever gave `loadCopy` that object finds it frozen.
- **A fallback that's a list or an object is frozen too,** and so is a constant a `show` step gives, and a list or object a schema's `.catch()` gives, which every user of that schema shares. Give none you mean to change.

## What's worked out from more than one value

Some of what a screen shows depends on more than one value: the number in "Bob 2" depends on the people before Bob, and a price's limits on the room's currency. Add a `show` step for these.

```ts
const seen = room.show(({ tables }) => ({
  people: tables.people.map((each, index) => ({
    id: each.id,
    label: `${index + 1}. ${each.values.name}`,
  })),
}));

const read = seen.reader(); // seen.rows and seen.act are the description's
```

- **Put here what has one right way to be seen, whatever the screen.** Leave one screen's question, such as what one person owes, to that screen's code.
- **Write it as a plain function of the stored parts.** Build the whole result each time, and keep nothing between calls. It runs once for each copy a reader is given, unless that's the copy it was given last.
- **A reader keeps what shows the same.** It compares the result with the one before, and gives each part that holds the same as the same object: the whole, a list, or a plain object inside. So nobody lists what a part is made from.
- **Give each item of a list an `id` of its own,** text or a number, that no other item in the list has. A reader then matches each item with the one that had its id before, so the items after one that was removed, or added before the end, stay the same objects. A list without them is matched place by place, and those items come back new.
- **Everything a reader gives is frozen:** each list and plain object in it, at any depth. So is what `show` gave, once a reader has it.
- **Give a tree: no object in two places.** One that's only partly new comes back as two objects that hold the same.
- **Give nothing that holds itself.** A second read of it runs out of stack.
- **Every item of a list needs an id for any to be matched by one.** One item with none, or two that share one, and the whole list is matched by place. An item under a new id is all new, and so is one that moved to another list.
- **Read nothing but the stored parts.** A clock or a random number would show differently on two phones.
- **Where a schema needs another value,** such as the room's currency, describe the value with `z.unknown()` and check it here.

## Changing this document

The reasons for these rules are in [sharedDefinition.meta.md](sharedDefinition.meta.md). Read it only when changing or questioning a rule here.
