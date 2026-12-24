# Shared document

[`sharedDocument.ts`](sharedDocument.ts) holds data that many phones change offline, as copies that merge as equals. Any copy can sync with any other, phone to phone or through a server. A caller describes its document by composing parts, as a zod schema is composed, and gets from the description:

- **typed reads** that need no further check, with the same object for whatever didn't change;
- **actions,** the only way to change the document, each on the part it changes;
- **a merge** it never writes: each part brings its own.

[`sharedRoom.ts`](../../domain/room/sharedRoom.readme.md) is built this way.

## Describing a document

```ts
import { type Infer, shared } from '@/utils/sharedDocument';

const person = shared.record({
  name: shared.string().min(1).fallback('Friend'),
  colour: shared.number().int().min(0).max(7).fallback(0),
});

const room = shared
  .record({
    title: shared.string().fallback('Receipt'),
    people: shared.list(person),
    paid: shared.set(shared.string()),
  })
  .actions((room, read) => ({
    join: (id: string, name: string) =>
      name.trim() === ''
        ? null
        : room.people.insert(id, { name, colour: read().people.length % 8 }),
  }));

type Room = Infer<typeof room>; // { title: string; people: readonly { id: string; value: … }[]; paid: readonly string[] }
```

Any part goes inside any other, and none knows where it sits, so one part can be used in any number of places.

| Part                          | Holds                                         | When phones write it at once                                    |
| :---------------------------- | :-------------------------------------------- | :-------------------------------------------------------------- |
| **A value**, such as `string` | One value, replaced whole                     | Every write is kept, and the part's resolver picks one          |
| **`record`**                  | A fixed shape of named parts                  | Each part merges on its own                                     |
| **`list`**                    | Parts in an order, each under an id           | Both items stay, in the order of their phones' ids              |
| **`set`**                     | Text, numbers, true or false, with no order   | Both members stay                                               |
| **`map`**                     | Parts under keys, in the order of the keys    | Both entries stay. Under one key, each part inside merges       |
| **`sortedSet`**               | Parts each under an id, in a worked-out order | Both items stay, each where its own value sorts                 |
| An entry put in and taken out | An item, a member, or a map's entry           | The collection's resolver picks: in for a set, out for the rest |

- **Store values that only make sense together as one value.** For example, a currency and its rate are one object, so a merge never mixes two phones' halves.
- **Store values that people change separately as separate parts.**
- **Name a record's part in up to 40 letters and digits, the first a lower-case letter.** `shared.record` throws for any other, where the description is made.
- **Use a set of ids, not a list written whole,** so two people can each add one at once.
- **Don't write the types.** `Infer<typeof room>` gives what a description shows.
- **Write a merge test beside the module,** as [Merge testing](../../../docs/engineering/testing/merge-testing.md) says. `npm run lint` fails without one.

### A value

| Part                                                      | Takes                                          |
| :-------------------------------------------------------- | :--------------------------------------------- |
| `shared.string()`, with `.min`, `.max`, `.regex`          | Text, of a length or a pattern                 |
| `shared.number()`, with `.int`, `.min`, `.max`            | A number, never `NaN` or an infinity           |
| `shared.boolean()`                                        | True or false                                  |
| `shared.literal('a', 'b', null)`                          | One of the values named                        |
| `shared.plainDate()` and the other seven `Temporal` kinds | That kind of date or time, in the ISO calendar |
| `shared.unknown()`                                        | Anything a document can hold, unchecked        |

Each has these, to say after its checks and in this order. The type check refuses 1 or 2 after 3 or 4:

1. **`.brand<Brand>()`,** to read it as a branded type. Give it a function, `.brand((text) => linkHrefSchema.safeParse(text).data ?? null)`, for a brand with rules of its own. A value earns the brand when the function gives one, and shows as what it gave.
2. **`.nullable()`,** to take null too.
3. **`.fallback(value)`,** for what shows when no write passes the checks, or none was made. Without one that's `undefined`.
4. **`.resolve(pick)`,** to choose among writes made at once.

- **A value that fails its checks is never shown, and stays stored.** Any phone may write anything, and a newer app may write what this one can't read.
- **A write that fails the checks is refused.** An action gives `null`, and nothing changes.
- **Use `unknown` only where a check needs another part,** such as an amount whose limits depend on the room's currency. Check it in the `select` of the part that holds both.
- **Write a date or a time as the object it is,** never as text. It reads back as one that equals it. Inside an `unknown` value, one can sit in a list or an object.
- **Write a URL as text,** with a brand that checks it. A document refuses a `URL`, since nothing can freeze one.

### How a value resolves

Neither of two phones that wrote without hearing each other wrote last. Every write stays until a phone that has heard them writes again, and a resolver chooses which to show.

- **`shared.either` is the default.** It gives the write from the phone whose id sorts last, which is no better than chance.
- **Write your own where one answer is right:** the larger, the longer, true if any is.
- **It gets only writes that pass the checks,** at least one, in an order every copy shares. The order says nothing of which was written first.
- **Give the same answer for the same values, and read nothing else:** no clock, no random number, no other part.
- **What it gives shows as it is.** A sum of numbers that each passed a `.max` may be over it.

Resolving changes what's shown and never what's stored.

### A collection

```ts
room.on(copy, phone).people.insert('ana', { name: 'Ana' }); // last
room.on(copy, phone).people.at('ana').name.set('Anna');
room.on(copy, phone).people.remove('ana');
room.on(copy, phone).paid.add('ana');

const scores = shared.map(shared.string(), shared.record({ points: shared.number().fallback(0) }));
scores.on(copy, phone).set('ana', { points: 3 }); // in place of any entry there
scores.on(copy, phone).at('ana').points.set(4);

const queue = shared.sortedSet(task, (shown) => shown.due); // a number or text
queue.on(copy, phone).add('t1', { due: 20 });
```

- **A list shows `{ id, value }` for each item,** in order. Give `shared.list(item, ids)` a value part to check and brand its ids.
- **A new item goes last,** after any the list has held. Its place never changes: nothing puts an item at a chosen place, or moves one.
  - **Give a new item an id no other phone could give it.** Where two phones each put one new id in at once, every copy keeps one of their two places, so the item moves on the copy whose place it wasn't.
- **A set shows false before true, then numbers by size, then text by code units,** which isn't a dictionary's order. `1` and `'1'` are two members.
- **A set's `add` and `remove` always write,** even for a member that's in or out already, so each counts against a write made at once. A list's `insert` and `remove` refuse those.
- **A map shows `{ key, value }` for each entry,** in the order of its keys: false before true, then numbers by size, then text by code units. `1` and `'1'` are two keys.
- **A map's `set` puts an entry in place of any under that key:** nothing its phone had heard there is left, so a part `set` isn't given shows its fallback. Use `at(key)` to change one part.
- **A sorted set shows `{ id, value }` for each item, in the order of what its function gives:** numbers by size, with one that isn't a number last of them, then text by code units, and two that sort alike by id. An item for which the function throws, or gives anything else, goes after all the rest. Nothing stores the order, so an item moves when what it's sorted by changes, and no two phones can disagree on it.
  - **Give the function nothing but the item to read,** and no locale's order: `localeCompare` sorts differently on two phones.
- **Taking an entry out replaces what the phone had heard of it,** and frees it. What another phone wrote there without hearing of the removal stays stored.
- **Which wins, in or out, is the collection's resolver,** given true for each write that put the entry in and false for each that took it out. What was written inside a removed entry counts as putting it in.
  - **So it does one collection down:** where an item is taken out as another phone writes inside an item of a list it holds, each list's own resolver says whether its item stays.
  - **`shared.addWins`** is a set's: the entry stays in. It then shows only what was written without hearing of the removal, and the rest shows its fallbacks.
  - **`shared.removeWins`** is a list's, a map's and a sorted set's: the entry stays out.
  - Say otherwise with `.resolve(…)`, before any `.select` or `.actions`.
- **An entry put back in starts again:** it holds nothing its phone had heard there. A list's item goes back in its first place, and so does each item of a list inside it: those it held before show in their old order, whatever order they're given in, and then the new ones.
- **An action on an entry that's out refuses,** and so does one on anything inside it.

### What a part shows: `select`

`.select(pick)` gives a part that shows what `pick` makes of what it showed. Use it for what has one right way to be seen, whatever the screen: a check that needs two parts, the number in "Bob 2", or a reference to something that's gone.

```ts
const seen = room.select(({ people, paid, ...rest }) => ({
  ...rest,
  people: people.map(({ id, value }) => ({ id, ...value, hasPaid: paid.includes(id) })),
}));
```

- **Hide a reference to what's gone in the `select` of the part that holds both.** A set of ids may name an entry that was taken out, or one a phone hasn't heard of yet. Nothing removes it for you.
- **Write it as a plain function of what it's given.** Build the whole result each time, and keep nothing between calls. A clock or a random number would show differently on two phones.
- **Leave one screen's question,** such as what one person owes, to that screen's code.
- **Give each item of a list an `id` of its own,** text or a number, that no other item in the list has, or a `key`, as a map's entries have. A reader then matches each item with the one that had it before.
- **Give a tree: no object in two places, and none that holds itself.**
- **Say `.select` after `.actions`** when the actions need the part's own reads: `read` gives what the part showed when `.actions` was said.

### What changes a part: actions

Each part comes with the actions that write it: `set` on a value; `insert`, `remove` and `at` on a list; `add` and `remove` on a set; `set`, `remove` and `at` on a map; `add`, `remove` and `at` on a sorted set; and each named part on a record. `.actions((part, read) => ({ … }))` adds more beside them, or replaces one of the same name.

- **An action gives the writes it makes, or `null` to refuse.** Build one from the part's own actions, and join several with `shared.together(…)`, which gives `null` if any refused.
- **Call one with `.on(copy, phone)`:** it gives the copy after, or `null` with nothing changed when the action refused or wrote nothing. Every write of one action happens together, or none does.
- **An action reads the copy as it was before its own writes.** Two inserts of one id in one action both pass the list's check, so keep ids apart yourself.
- **Treat an action's check as a courtesy to the person, not a rule the data keeps.** Two phones can each pass a check and merge into something neither would allow, and a phone on another version checks differently. What holds after a merge is each value's checks and fallback.
- **Copies send what an action wrote, never the action.** So an action can read anything, and needn't give the same writes twice.

## Reading

```ts
const read = room.reader(); // one for each open document, kept while it's open
const shown = read(copy);
```

- **Make one reader for each open document,** and give it each copy the document comes to. `room.read(copy)` reads once.
- **Compare by identity to tell what changed.** Read the same copy twice and the result is the same object. After a change, each list, item and plain object is the same object as before unless what it shows differs.
- **That holds however the copy was made:** by an edit, a change from another phone, a whole state, or a copy loaded from storage. A reader compares what it reads with what it gave before.
- **A date or a time that's the same one is kept.** Any other value that isn't a plain list or a plain object, such as a `Map`, is compared by identity alone. Plain means made by a literal or JSON: no class, no getter, and nothing but its items or its own listed keys.
- **What a reader gives can't be changed.** Every list and plain object in it is frozen, at any depth, and so is what a `select` gave, and a fallback. A change throws.
- **A value an `unknown` part shows is frozen where the copy holds it.** A copy is never changed in place, so nothing notices but whoever gave `loadCopy` that object.

## Syncing and storing a copy

```ts
const server = receive(emptyCopy(), messageFor(phone, {}));
```

- **Make a new random phone id each time a copy is loaded, and never store it.** Two changes with one id and number leave copies different for good.
- **Make another when `versionOf` counts more changes under the id than this load made.** Someone else has used it. [`openRoomCopy`](../../sync/roomCopyStore.ts) does both.
- **Make each entry's id once, at random, where it's added,** with [`createShortId`](../shortId.ts). A document repeats an id wherever it's named, so a long one costs each time.
- **Keep the document's id beside one of these wherever documents meet,** such as in a table across rooms. They're unique only within one.
- **Sync two copies** by giving `receive` what `messageFor(other, versionOf(mine))` returns. It never throws, whatever arrives.
- **Join two copies the same device made with `joinCopies`,** such as a tab's and the one another tab stored, or load the stored one with `loadCopy` alone. Never `receive` one as a message: a whole state forgets which changes were unsent, and the server takes none from a phone.
- **Ask the person to update when `isReadable(message)` is false.** A newer app sent it. Nothing is lost: the updated app asks for it again.
- **Store the whole copy, as `storable(copy)` gives it,** never the copy itself. JSON would write a date as bare text. `loadCopy` reads it back, and gives `null` for one this app can't read, so leave it stored.
- **Take `Stored<…>` wherever a copy, or a part of one, leaves:** a storage's parameter, or a function that writes JSON. Only `storable` and `messageFor` give one.
- **Send what `messageFor` gives as it is.** It's ready for JSON, and `receive` reads it back.
- **A copy keeps whatever it's sent that it can merge,** described or not. A server needs no description, and an older app passes on what a newer one wrote.

## When two versions of the app share a document

- **A part this app doesn't describe is kept and passed on,** and not shown.
- **A part another app holds as another kind shows as though nothing were there:** a list where this app has a value or a record, say. Both stay stored, and each app shows its own.
  - **But not one collection where this app has another.** All of them store entries alike. A list shows only entries with a place, so nothing of a set. A set shows any id of a list that reads as one of its members: a set of numbers over a list with ids `1` and `x` shows 1. A map does the same with its keys, and a sorted set shows a list's items in its own order.
- **Renaming a part, or changing its kind, has no support yet.** [#528](https://github.com/DetweilerRyan/split/issues/528) has the plan. Until then, break old documents [while the project is in alpha](../../../AGENTS.md#project-stage), or add the new part under a new name and read both in a `select`.

## What it can't do

- **Keep a rule about the whole document,** such as a cap on a total. Phones that can't hear each other can't keep it. Show the problem instead.
- **Merge text two people type together.** It keeps one of the two texts.
- **Put a list's item at a chosen place, or move one.** [#528](https://github.com/DetweilerRyan/split/issues/528) has why. A sorted set gives an order that can change, from a value each item holds.
- **Hold a part more than 12 parts and entries deep.** An action that would write deeper throws, since no value it's given could mend that.
- **Hold a set's member or a map's key that takes more than 200 characters to write as JSON,** which is 198 of text with nothing to escape, or a list's or sorted set's id over 200. `add`, `insert` and a map's `set` refuse one.
- **Hold a member or a key that wouldn't read back as itself:** an infinity, which JSON writes as null, or one whose brand gives something new each time it's asked. They're refused the same way.
- **Check a whole state against the changes it counts.** It's trusted, so take one only from the document's server, as `convex/rooms.ts` does of phones. That must change before phones sync with no server: [the sidecar](sharedDocument.meta.md#whole-states-are-trusted) says how.
- **Say who made a change.** Any phone can write under any id, and one that lies can erase values. [The sidecar](sharedDocument.meta.md#what-one-still-can) lists what a hostile phone can still do.
- **Say which of two writes was made first,** by the clock or any counter. A write is after only those its phone had heard.
- **Shrink below what was ever placed.** An entry taken out leaves its place, in a list, and one small write that says it's out.

## Changing this module

Most needs don't change it: a new part of a document is a new name in a description.

- **Everything it's built from is in this folder,** and nothing outside imports any of it but `sharedDocument.ts` and, in a test, `sharedDocument.testing.ts`. `npm run lint` refuses another import.
- **What a caller describes with, each part in a file named for it:**
  - `part.ts` says what every part is, and gives `select`, `actions` and readers;
  - `value.ts` says what every value part is, with the resolvers, and `string.ts`, `number.ts`, `boolean.ts`, `literal.ts`, `unknown.ts` and `temporal.ts` each have one kind;
  - `record.ts`, `list.ts`, `set.ts`, `map.ts` and `sortedSet.ts` each have one, and `entry.ts` what the collections share: whether an entry is in;
  - `sharing.ts` keeps a reader's results the same objects, and freezes them.
- **What merges, which knows nothing of a description:**
  - `write.ts` says what can be written, and `state.ts` what's stored and how two states merge;
  - `cell.ts` says which writes of a value are kept, and `stamp.ts` orders them;
  - `listOrder.ts` orders a list, and `version.ts` finds what a copy lacks;
  - `held.ts` says which values are held as objects and how each is stored;
  - `copy.ts` records, sends, receives and stores.
- **Run `npm run test:mutation:merge` after any change here.** It plants bugs in every module of this folder, runs the folder's tests against each, and fails when they miss too many. [`stryker.config.json`](stryker.config.json) sets where and how many.

### Add a kind of part

A new part is built from what's stored already: a value's writes, a record's named parts, and entries that are in or out, with or without a place.

1. Write it in a file of its own, named for it, as a `Core`: how it reads the node it's given, the actions that write there, and how a new one is filled.
   - Put its tests beside it, in `<part>.test.ts`.
2. Read through `remembered`, so a stored node that didn't change is read once.
3. Refuse every action when `isIn` is false, and pass `isIn` down to what it holds.
4. Add it to `shared` in `sharedDocument.ts`, and test it with `describeMerging`.

- **Never give a part a merge of its own.** A part decides what's shown and which writes an action makes. How copies merge is `state.ts`'s alone, so a server merges with no description.

### Add a kind of write

1. Add it to `write.ts`, and say in `nodeOfWrite` in `state.ts` what it means as a state.
2. Merge any new part of the state in `joinNodes` or `joinEntries`, as a cell or the earliest of two. If it writes over cells, name them in `cellsUnder`, and in `lessNode` and `replacedNode`.
3. Add it to `plainDocument.testing.ts`, `races.testing.ts` and [`sharedDocument.merge.property.test.ts`](sharedDocument.merge.property.test.ts).
4. Follow [Change how a document is stored](#change-how-a-document-is-stored), since the state gained a part.

### Add a kind of value

A copy holds a date or a time as the object it is, and stores it as `{ "$type": …, "$value": … }`. To add a kind:

1. Add only a kind nothing can change once it's made, as no `Temporal` value can be. A copy's values are shared by everything that reads it.
2. Add it to `KINDS` in `held.ts`: its tag, the text one writes as, and how to make one from that text.
3. Check that its text reads back as a value that writes the same text. `decoded` reads no other.
4. Add a part for it to `temporal.ts`, or a file of its own, and to `shared`.
5. Add one to `HELD` in [`sharedDocument.test.ts`](sharedDocument.test.ts), and its stored form to `small` in [`sharedDocument.hostile.property.test.ts`](sharedDocument.hostile.property.test.ts).

- **Never change what a tag means, or how its kind writes.** Every copy, on any version of the app, must read one the same way.
- **An older app keeps a value of a kind it doesn't know** as the tagged object, and passes it on. A part shows its fallback there until the app is updated.
- **Only a date in the ISO calendar is held.** A write of one in another is refused, and a tag that names a calendar stays a plain object on every phone.
- **Compare two values as `encoded` gives them,** never as JSON writes them. JSON writes a date as bare text, the same as that text written.
- **Read a value only once its depth is checked,** as `valueSchema` does. `decoded` goes through every part of what it's given.

### Change which writes are kept

Every rule in `cell.ts` and `state.ts` must give the same state on every copy, whatever order changes arrive in.

- **Never add a clock or counter that phones share,** to order writes or entries. One broken phone can run it to its end for every phone. Order one phone's writes by the change's number, then the write's place in it, and different phones' by what each had heard.
- **Never take a whole state a copy couldn't hold.** `receivedStateSchema` in `state.ts` says which those are.
- **Read each write once.** A hostile phone can send thousands of one value.
- **Run [`sharedDocument.hostile.property.test.ts`](sharedDocument.hostile.property.test.ts) after any change here,** and add to it what a broken phone could send of anything new.
- **Never cap how many writes a cell keeps.** Two copies that cut theirs at different moments would end different, as [the sidecar](sharedDocument.meta.md#keeping-writes-made-at-once) shows.
- **Never let a change claim to replace a write its phone hadn't heard.** Claiming too little is safe.
- **Keep `plainDocument.testing.ts` separate from the code it checks.**

### Change how a document is stored

1. Raise `FORMAT` in `state.ts`.
2. Convert the older format in `loadCopy` and `receive`, or let old documents go [while the project is in alpha](../../../AGENTS.md#project-stage).
3. Check that converting two copies then merging them gives what merging then converting gives. Keep each stamp, and never use the clock or a random number.
4. Keep the test of the older stored copy, and add one for the new format.

The reasons for this design are in [sharedDocument.meta.md](sharedDocument.meta.md). Read it only when changing or questioning the module.
