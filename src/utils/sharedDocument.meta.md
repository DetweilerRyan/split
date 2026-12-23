# Shared document: reasons

The reasons for [the shared document](sharedDocument.readme.md). The sources behind its rules are in [merge design's sidecar](../../docs/engineering/merge-design.meta.md).

## Why a shared document

- **The merge is one deep module that others build on,** with a rule or two of their own on top. The hardest problems are then solved once, and a less capable model can add to a room without touching them.
  - **Option not taken: one merge rule for each field of a room,** as `roomChanges.ts` held in 781 lines. Adding a field there meant a new kind of change, a new merge rule and new tests of each race.
- **Copies merge as equals and sync by difference,** as Yjs's do. The app can then work local first, and phones can later pass changes to each other, which keeps load off the server.
  - **Option not taken: a server that orders changes.** Copies then can't merge without it.
  - **Option not taken: Yjs stored in Convex.** Its rows are opaque bytes: no query across rooms, and no rules of our own.

## The pieces, and how they merge

- **Five pieces, and no more.** They're what a receipt needs.
  - **Options not taken: counters, text, nested documents, moving a row, and a merge rule chosen for each field.** Each is a step towards a general-purpose CRDT, which this isn't meant to become.
- **A document isn't declared.** Writes name their table and value, and the module on top checks what it reads. An older app then keeps and passes on a value it doesn't know, so adding one needs no new format.
- **Every part merges on its own,** as a cell, the earliest add or a flag that never clears. The whole merge is then commutative, associative and idempotent, so a copy can merge with any other, in any pattern.
- **Changes and whole states merge through one function, `join`,** then drop what was replaced. A change names what it replaces; a whole state shows it, by its version.
- **A change's writes happen together.** A copy that can't read one write takes none, so it never shows half an edit.
- **A removal drops what it hides,** as part of every merge. Removals never clear, so dropping early or late ends the same.
- **`record` gives null if the copy didn't take its own change.** It guards against an edit that looks made and isn't.

## Changes and versions

- **Changes carry their phone's sequence number, and each copy a version.** One counter for each phone gives both dedupe and the diff. Its size grows with loads that write, not with changes.
- **A change waits for its phone's earlier ones, and for any write it replaces.** A version then always means a phone's first changes, and a replaced write never comes back late.
  - **It doesn't wait for everything its phone had heard,** so a change this app can't read holds up only what's written over it.
- **A change this app can't read isn't claimed.** An updated app asks for it again, so nothing is lost.
  - **Option not taken: holding it, and saying the version has it,** as `roomChanges.ts` did. It's more to keep, for no gain.
  - **Cost:** the phone that made it can't reach others through an older server until that updates, so the server deploys first.
- **A copy that dropped its log sends its whole state.** After merging one, a copy keeps the rest of its own log, so it can still send its own unsent changes one by one.
- **A new phone id each load.** A change sent but never saved comes back from the copy that got it.
  - **Option not taken: a save before each send,** so a reload could go on with the same id.
  - **Option not taken: detecting a reused phone id.** [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows that version vectors can't, and names changes by their hash instead.
- **Each format reads only its own.** Only test deployments ever stored formats 1 and 2.

## Rows

- **One add of an id keeps its place: the first in stamp order.** Ids are random, so two adds of one id need a bug, a hostile phone, or a module that names rows itself, as the receipt room's seed names items.
  - **Option not taken: keeping the last.** A repeated add then hid every row.
- **Rows in a ring, or put after one in a ring, list last,** started from in the order of their ids. So one may list before the row it was put after, the same on every copy. No honest phone makes one: it adds a row after one it lists. A hostile one could otherwise hide every row.
- **Rows put after the same row list by phone id.** A phone adds a row after the last it lists, so such rows were added at once.
- **Row keys carry a prefix,** since a row's id may be `__proto__`, which zod drops from a record.

## Keeping writes made at once

- **A cell keeps each write made without hearing another,** and a rule picks which to show. The rule then can't affect what copies store, so a wrong one can't leave them different.
  - **Option not taken: keeping only the write that shows.** A part couldn't then choose how it resolves.
  - **Cost:** a harder engine, and about 1% in size, [below](#measurements).
  - **Risk weighed:** that the harder engine makes a leaky abstraction, one that breaks the practices production CRDTs rest on.
- **A whole state needs no record of what was replaced.** A copy that has heard a write and doesn't hold it has replaced it. This is how [delta-state CRDTs](https://arxiv.org/abs/1603.01529) keep such sets.
- **A change names what it replaces as a version,** one count for each other phone with a write there. Its phone had heard that many of their changes, so it never claims too much.
- **At most 64 phones in one change.** A hostile phone could leave thousands of writes of one value, each under a new id. Without the cap, the next write would be too large to record. With it, each write clears up to 64.
- **No cap on how many writes a cell keeps.** Say it's two, and one copy holds writes 5, 6 and 7, so it drops 5. Then write 8 replaces 6 and 7, and that copy holds only 8. A copy that heard 8 before 5 holds both.
  - **Cost:** a hostile phone can grow a document without end, as it could by adding rows.
- **Different writes that share a stamp pick the larger as stored, in JSON with sorted keys,** so storage that reorders keys changes nothing.
- **Two changes under one phone id and number leave copies different for good.** Each copy takes the one it hears first, and their versions then match, so neither asks again. [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) describes it in section 2.3.1. A whole-state merge makes them agree, by dropping both writes. Phone ids are random and never reused, so this needs a bug or a hostile phone.

## What a hostile phone can't do

On 2026-12-18 an independent review of [#461](https://github.com/DetweilerRyan/split/pull/461) reproduced three failures that honest phones can't cause, and a second found two more. Each rule here answers one.

- **A write is named by its phone, its change's number and its place in the change.** This is how [delta-state CRDTs](https://arxiv.org/abs/1603.01529) name writes.
  - **Option not taken: a tick that says which of one phone's writes was later.** A phone may set a tick to anything, and the same changes then left two copies different, with nothing more to sync.
- **A whole state is refused unless a copy could hold it:** in each cell one write for each phone, in stamp order, each from a change its version counts, and each row under an id a write could name. The same paper's merge gives one answer in any order only when what a copy has heard covers what it holds.
  - **Without the check,** one state with a write from a change it didn't count left a value nobody could change: every later write said it had seen that change, and waited for it for good.
- **Merging reads each write once.** Comparing each with every other, 4,000 writes of one value took 5.5 s to receive, and every merge after took seconds. [Riak](https://docs.riak.com/riak/kv/latest/learn/concepts/causal-context/index.html) warns that many writes of one value kept together cost latency and memory. 6,000 took about 0.2 s on the sandbox, on 2026-12-18.
- **A value nests at most 32 deep.** One 4,900 deep fitted the size limit, and merging it ran out of stack.
- **A message of any length is received, and a value JSON can't hold is refused.** A message of 130,000 changes ran `receive` out of stack, and such a value made `loadCopy` throw.
- **[`sharedDocument.hostile.property.test.ts`](sharedDocument.hostile.property.test.ts) plays what honest phones never send,** to several copies in different orders. Each check was seen to fail with its fix taken out.

### What one still can

- **Write as any phone,** since nothing in a change proves who sent it. A room's link is the only key.
- **Lose another phone's edit, unseen.** A change sent under a phone's id and its next number takes that number on every copy that hears it first. The phone's own change is then dropped there, the versions match, and the phone shows as synced. Yjs skips a second struct under one client and clock in the same way, without comparing them (`encoding.js` in 13.6.33).
  - **A phone that sees more changes under its id than it made takes a new id,** as Yjs does (`Transaction.js`: "Changed the client-id because another client seems to be using it"). It can't notice a forged change that shares a number with one of its own.
- **Erase what a copy holds, or leave copies different,** with a false whole state: one that counts a change and holds nothing from it, or something else. Version vectors can't tell either from a true one. The server takes no whole state from a phone, so this needs the server itself, or a path that skips it. [Whole states are trusted](#whole-states-are-trusted) says more.
- **Use up a phone's numbers,** with a whole state that counts the highest number for it. Only the server sends whole states, so this needs the server itself. A change at the highest number does nothing: it waits for those before it.
- **Grow a document to Convex's limit,** with rows or with writes of one value. A flood of one value clears 64 writes at a time.

### Whole states are trusted

- **A whole state is taken as a full account of the changes it counts.** Nothing checks it against the changes themselves.
- **That's safe while the server sends every whole state, and takes none.** `rooms:take` merges only single changes, so each whole state a phone receives is one the server built from changes.
  - **Option not taken: the server taking a whole state from a phone.** Someone with the room's link could send it a false one.
  - **Cost:** a server that lost a room can't get back from a phone what the phone only ever held as a whole state. The phone then never shows as synced, and its store says so once.
- **A phone never needs to send one: `joinCopies` joins a device's own copies and keeps both logs.**
  - **Option not taken: loading the stored copy as a whole state after a reload.** It forgot which changes were unsent, and [#461](https://github.com/DetweilerRyan/split/pull/461)'s fourth review, in December 2026, found an edit lost that way.
- **Peer to peer needs a real remedy first.** With no server, any phone's whole state reaches every other. [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows version counts can't tell a false account from a true one, in section 2.3.1. The two remedies known:
  - **only a party every phone trusts sends whole states,** which peer to peer rules out;
  - **changes named by a hash of what they say and what they follow,** as that paper sets out, so no two changes share a name. That alone checks changes, not whole states: phones must then sync by changes only, or a whole state must come with proof, such as a signature from a party they trust.
- **Each of those designs needs a change as it was received,** since each one that can be checked checks changes, never states. `convex/rooms.ts` stores each change as parsed and written out again, so with its keys in the schema's order, not the sender's. A hash or signature must be worked out over that form, or the server must start keeping the text as sent.
- **[#466](https://github.com/DetweilerRyan/split/issues/466) tracks it.**

## No clock that phones share

- **A stamp has no tick.** Nothing orders two writes made without hearing each other but their phones' ids. [The research](https://github.com/DetweilerRyan/split/pull/461#issuecomment-7846389609), on 2026-12-18, found that only this engine had ordered rows by a counter phones share.
  - **Option not taken: a stamp of `[tick, phone, seq, write]`,** the tick one more than the highest its phone had seen. It showed, of writes made at once, the one whose phone had heard the most. But one change at the highest tick spoiled it for every phone: each later stamp tied on it, and an honest row could list out of place.
  - **Option not taken: a hybrid logical clock,** which adds wall time to each stamp. It bounds a far-future stamp only where each phone refuses one too far from its own clock. Phones whose clocks differ would then refuse different changes, and their copies would differ.
  - **Yjs has no such clock.** It orders rows by what each was put after, then by client id (`Item.js`, lines 466 to 474), and a map's value is its list's last item. Loro works its counter out from the changes a change follows, and ignores the one declared.
- **No order between phones is lost.** A write made after hearing another replaces it, by what its change saw. Of writes made without hearing each other, none was first.
- **Of writes made at once, the phone whose id sorts last shows.** Ids are random, so it favours nobody over many loads.
  - **Cost:** within one load, a phone's id wins or loses every tie against another's.
  - **Cost:** a lean towards the newer write is lost. A phone back from a day offline shows its old write over today's about half the time. Both are kept, and nothing yet shows a person the other. Yjs maps behave the same.

## Short ids and stamps

- **Ids of 12 letters and digits,** about 71 bits. They need only be unique within one room. Yjs 13 names each loaded document by 32 random bits (`Doc.js`), and [Loro](https://loro.dev/docs/concepts/peerid_management) by 64.
  - **Option not taken: UUIDs with a URN prefix.** The prefix adds nothing, and the ids are longer than one room needs. Short ids and list stamps together halved a room's stored size, [below](#measurements).
- **A room's id stays a UUID,** since whoever has it can open the room.
- **A stamp is a list,** `[phone, seq, write]`, since one is stored with every value. A change's own stamp stays an object, as there's one for each change.
- **Option not taken: numbering phones and rows,** as Automerge does, which would save about a third more. Each copy would number them its own way, so equal copies would no longer look equal.
- **Option not taken: compressing the room.** It saves about 90%, but Convex's runtime has no `CompressionStream`, so it needs a library. It can be added later, where a room is stored.

## Dates and times

- **A copy in use holds a date or a time as what it is,** and an encoder runs wherever a copy leaves. Held as text, the receipt room made each anew on every change, so a reader gave a new object each time, as [#492](https://github.com/DetweilerRyan/split/issues/492) says. It's a preference for a document holding a value as what it is.
  - **Option not taken: a codec on each value in a description,** with the engine still storing JSON. Its merit: the engine and the stored format stay as they were.
- **The stored form is EJSON's:** an object of `$type` and `$value`. Meteor's EJSON and MongoDB's Extended JSON both tag a value this way.
- **Every `Temporal` type is held.** The receipt room uses two, and a table of eight is no harder to keep than one of two. An older app keeps a kind it lacks, so adding one later is safe too.
- **Format 4.** The layout is format 3's. But an app on format 3 shows a tagged object where this one shows a date, and the receipt room read a date as text, so each would misread the other's room. Old rooms are let go, as alpha allows.

### What's read as a date

- **A tag this app doesn't know is kept, where EJSON throws.** #470's rule 2 asks an older app to keep what it can't read and pass it on. The tagged object stays a plain object in the copy, and goes out as it came. Automerge keeps an unknown scalar the same way.
  - **Option not taken: refusing the change.** A change is taken whole or not at all, so refusing one tag would hold back every later change from its phone, and anyone with the room's link could do that to a room.
  - **Option not taken yet: keeping it, and asking the person to update.** The engine would have to say upward that it holds a tag it can't read, and tell a newer app's kind from junk, and no screen exists to show it. [#470](https://github.com/DetweilerRyan/split/issues/470) notes it.
- **Only text written just as its kind writes it is read.** `20261219` is a date to `Temporal.PlainDate.from`, and would go back out as `2026-12-19`. Two copies would then store one change differently, and where two writes share a stamp they could keep different ones. So such text stays a plain object, as an older app keeps it.
  - **Reading then writing gives back what came in,** but for a known tag sent with `$value` before `$type`, which goes out the other way round. Merging sorts keys, so that changes nothing.
  - **Option not taken: reading whatever `Temporal` accepts.** That's the difference above.
  - **Option not taken: reading that, and keeping the text it came as.** Every value would carry two things through the engine.
- **A plain object that would read back as a date is refused by `record`,** where EJSON escapes one. `record` already refuses whatever storage wouldn't give back as written, and nothing honest writes such an object.
  - **Option not taken: escaping one.** It adds a second shape every phone must agree on, which itself needs escaping. It can be added later, as a tag older apps would keep.
  - **Option not taken: taking it, and letting it read back as a date.** A caller wouldn't get back what it wrote.
- **Only in the ISO calendar.** A review in December 2026 found that a date in the Hebrew calendar was a date on a phone with `Temporal` built in and a plain object on the polyfill, which says "Unknown calendar hebrew; might need temporal-polyfill/full". Both phones were honest and up to date, and showed different things. A calendar shows in a date's text as `[u-ca=…]`, so it's told from the text, the same on every phone. Automerge's and Convex's stored dates have no calendar either.
  - **Option not taken: leaving it to the readme.** The two phones above would still differ.
  - **Option not taken: the polyfill's full build on every iPhone.** It adds to the download on the slowest phones, for calendars no screen uses.
  - **Gap:** a time zone's name can still read on one phone and not another, where browsers differ.
- **The kinds are a fixed list here, and no caller adds one.** A kind decides whether two values are the same one, so every phone must hold the same list.
  - **Option not taken: kinds a caller registers by name,** as EJSON's `addType` and superjson's `registerCustom` do. A list filled in from outside depends on what each phone has loaded.
  - **Option not taken yet: kinds a description declares.** Nothing needs a kind of its own.
  - **Reopen when:** something does. A description that declares its kinds avoids a list shared by the whole app.
- **A URL is held as text, not as a `URL`.** Nothing can freeze a `URL`, and everything that reads a copy shares its values. [The types guide's sidecar](../../docs/engineering/types-and-schemas.meta.md#values-with-rules) has why one makes poor data anywhere.
  - **Option not taken: holding a `URL`, and lending a copy of it on each read.** Built and taken out in December 2026: a lent one that was changed still showed on that phone, since readers of one description share what they give.

### Comparing and measuring a value

- **Values are compared as stored.** `JSON.stringify` calls a date's `toJSON`, which gives bare text. Where two writes share a stamp, a date and the text it writes as would tie, and each copy would keep the one it saw first.
- **A value is read after its depth is checked,** inside `valueSchema`. Reading goes through every part, and a message 20,000 lists deep would run out of stack before the check.
- **A value's size is that of its stored form,** so a limit means the same on every copy.

### Where a copy leaves

- **There's one function, `storable`.** `messageFor` calls it, so a message is ready for JSON. A caller calls it on what it stores.
  - **Cost:** it goes through the whole copy each time one is stored or sent whole. It gives back the same objects where nothing in them is held this way, so it copies only around a date.
- **An edge takes only what `storable` gave, by its type.** `Stored<T>` is `T` with a mark only `storable` gives. `RoomCopyStorage` takes it, and so does the one function that writes JSON in `convex/rooms.ts`.
  - **Why:** a copy can't be given to JSON or a device's storage as it is, and two of the three ways it fails are silent. `JSON.stringify` writes a date as bare text: the value comes back as text, and what's built on it shows its fallback. `structuredClone` throws for a built-in `Temporal` value. For the polyfill's it gives an empty object and throws nothing, so on an iPhone a date stored as it is would be lost without a word.
  - **Evidence:** the type found a mistake the day it was added. The browser test of IndexedDB stored copies as they were.
  - **Option not taken yet: a provider that owns storing and sending.** It would wrap two edges of a few lines each, `roomCopyStore`'s server and its storage. Peer to peer adds a third, which is when one would earn its place.
  - **Option not taken: a `toJSON` on a copy.** It puts a method on what's otherwise plain data.
  - **Cost:** `JSON.stringify` itself still takes anything.
- **Yjs's providers are a model for where a copy leaves, and not for what's encoded.** They carry binary updates without reading them, and a `Y.Map` holds only what JSON can and bytes.
- **A copy in use isn't an edge.** [The types guide](../../docs/engineering/types-and-schemas.md#codecs) says an edge holds a value's encoded form, and a copy's edges are what `storable` gives. The guide says so in one line that points here.
  - **Option not taken: leaving that line out.** A session that read only the guide would turn a date to text before writing it.
  - **Option not taken: naming `Stored` in the guide too.** The readme already says to take it at an edge, and the guide points there.

### What it costs the server

- **The server needs `Temporal`.** `convex/rooms.ts` imports the polyfill first. Without it `held.ts` still loads, since it names `Temporal` only when it reads or writes a value. `receive` would then take no change that holds an object, as if it couldn't read it, and `storable` would throw.
- **Reading a tag costs more than reading text,** most on the polyfill, which the server and iPhones use. In a review in December 2026, a 978 KiB state of 20,000 `Temporal.Duration` tags took 751 ms to load, where the same state took 10 ms before a tag was read. Only a hostile phone makes one, and one can already stop a room's writes by filling it to Convex's limit. The cost is left as it is: [#506](https://github.com/DetweilerRyan/split/issues/506) has append-only writes, where a write never loads the room.
  - **Option not taken: a server that merges without reading values.** It gives the engine two ways in.
  - **Option not taken: a limit on the tags in one value.** It doesn't bound a state's.

## Measurements

Taken on [#461](https://github.com/DetweilerRyan/split/pull/461) on 2026-12-17 and 18.

- **`npm run test:mutation:merge`:** 827 of 864 planted bugs caught, 95.7%, in about 25 minutes. Read one by one, those left don't change what the module does, or were there before. It fails under 95%.
  - **Honest tests alone weren't enough.** Before the hostile tests, 96.9% of planted bugs were caught, and none of the three failures a review found.
  - **It found gaps its author had missed.** No test made several writes in one change, no two phones added one id, and every run started from a full document.
- **Room sizes,** as Convex stores them, before and after ids of 12 characters and stamps as lists:

  | Room                                      |       Before |   After |
  | :---------------------------------------- | -----------: | ------: |
  | 8 people, 30 items                        |       38 KiB |  18 KiB |
  | 20 people who each claim all of 200 items |    1,023 KiB | 486 KiB |
  | 40 people who each claim all of 200 items | not measured | 914 KiB |

  Convex's limit for one document is 1,024 KiB. In the last, recording an edit took 20 ms, and merging a whole state 84 ms, on the sandbox.

- **Keeping writes made at once** costs about 1%, measured before ids and stamps were shortened.
  - **The worst case measured:** 8 people who each rename all 30 items at once take 30 KiB, from 18, until someone writes those names again.
  - **With 20 people and 200 items,** an edit went from 8.4 to 9.1 ms, and a whole merge from 40 to 48 ms.
