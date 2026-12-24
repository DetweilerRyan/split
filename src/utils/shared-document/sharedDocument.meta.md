# Shared document: reasons

The reasons for [the shared document](sharedDocument.readme.md). [#528](https://github.com/DetweilerRyan/split/issues/528) has what composing it from parts is meant to reach, and [#470](https://github.com/DetweilerRyan/split/issues/470) the rules its reads and actions answer. The sources behind its rules are in [merge design's sidecar](../../../docs/engineering/merge-design.meta.md).

## Why a shared document

- **The merge is one deep module that others build on,** with a rule or two of their own on top. The hardest problems are then solved once, and a less capable model can add to a room without touching them.
  - **Option not taken: one merge rule for each field of a room,** as `roomChanges.ts` held in 781 lines. Adding a field there meant a new kind of change, a new merge rule and new tests of each race.
- **Copies merge as equals and sync by difference,** as Yjs's do. The app can then work local first, and phones can later pass changes to each other, which keeps load off the server.
  - **Option not taken: a server that orders changes.** Copies then can't merge without it.
  - **Option not taken: Yjs stored in Convex.** Its rows are opaque bytes: no query across rooms, and no rules of our own.

## One folder, and a file for each part

- **All of it is in `src/utils/shared-document/`,** with no leading `_`, and each part a caller describes with has a file named for it. A module's tests then sit beside the one part they cover, and adding a part adds a file.
  - **Option not taken: the module at `src/utils/`'s root, with its parts in a private `_shared-document/` folder beside it.** A leading `_` is for a route's own folder in `app/`, where Next.js keeps it out of routing. In `src/utils/` and `src/domain/` it marked nothing a tool read.
  - **Cost:** nothing in the folder's name says which of its modules others may import. `scripts/check-merge-tests.ts` says it, in `npm run lint`: `sharedDocument.ts`, and `sharedDocument.testing.ts` in a test.
- **The planted-bug run's config is in the folder,** as the Stop hook's is in its own, so what it plants bugs in and the tests it runs are said beside the code.

## Parts, and how they merge

- **A document is a tree of nodes, and a description says what each is.** A node can hold a value's writes, named parts and entries. Any part then goes inside any other, and none needs to know where it sits.
  - **Option not taken: one fixed shape of values, tables of rows, and links between two tables, with a module on top that described it.** A description could only mirror the shape: a list inside an item, or one part used in two places, had nowhere to be stored. Composition stopped at three levels, and a link had to name its two tables, so no part was free of its surroundings.
- **The kinds of node are fixed here, and a part chooses among them.** A part decides what's shown and which writes an action makes, never how copies merge. So merging is proved once for each kind, a server merges with no description, and an older app merges what a newer one wrote.
  - **Option not taken: each part bringing its own merge,** as [Collabs](https://arxiv.org/pdf/2212.02618) does (read 2026-12-23). It leaves the most room for new kinds. But any caller's part could then break convergence, and every copy, the server's too, would need the same description to merge.
  - **Reopen when:** a kind is wanted that a value's writes, named parts and entries can't hold. It's added in `state.ts`, for every part to use.
- **Stored data says what kind each node is,** by which of `cell`, `parts` and `entries` it holds. No write has to create a part before another writes inside it, so two phones can't each create one and lose the other's. [Loro](https://loro.dev/blog/mergeable-containers) added mergeable containers to stop that (read 2026-12-23).
- **Every collection stores its entries alike,** so stored data doesn't say which kind of collection a node is. A list tells its own by their places, and a set by keys that read back as its members.
  - **Gap:** a set described where a list is stored shows the list's ids that read as its members. A kind written into each entry's key would end that. [#528](https://github.com/DetweilerRyan/split/issues/528) has the question.
- **A node may hold more than one kind.** Two versions of the app that disagree on a part each write their own. Both stay, and each app shows its own kind, or its fallback.
  - **Option not taken: refusing a change that writes another kind.** A change is taken whole or not at all, so one such write would hold back every later change from its phone, and anyone with the room's link could stall a room so.
  - **Option not taken: one kind winning.** It destroys what an up-to-date phone wrote, and copies differ unless each picks the same winner.
  - **Cost:** old tabs and new tabs each show their own value until the old ones reload. [#528](https://github.com/DetweilerRyan/split/issues/528) plans a version on each part, and a guard, for that.
- **A document isn't declared to what merges.** A write names a path, and a description checks what it reads. An older app then keeps and passes on a part it doesn't know, so adding one needs no new format.
- **Each thing a node holds merges on its own,** as a cell or the earlier of two places. The whole merge is then commutative, associative and idempotent, so a copy can merge with any other, in any pattern.
- **Changes and whole states merge through one function, `joinNodes`,** then drop what was replaced. A change names what it replaces; a whole state shows it, by its version.
- **A change's writes happen together.** A copy that can't read one write takes none, so it never shows half an edit.
- **A path has at most 12 steps, and a stored state's schema is built to that depth.** A state nested deeper is refused before anything walks it, so none can run a copy out of stack. The receipt room's deepest path has four.
- **A node or an entry that holds nothing is never stored,** and a whole state with one is refused. Equal copies are then stored alike, which the merge tests rely on to compare them.
- **`record`, in `copy.ts`, gives null if the copy didn't take its own change.** It guards against an edit that looks made and isn't.
- **`record` checks a change's shape before it reads a write.** A caller with no types can pass anything, and a write with no path threw where it should have been refused.

## The module's own values

- **A value part has checks of its own, and takes no zod schema.** A check passes a value or refuses it and never changes one, so what's stored is what's shown, but for a brand's function, which the readme says may give another. What merges loads no schema of the app's.
  - **Option not taken: a part that takes any zod schema.** One can transform: a schema that turned text to a number stored what it wouldn't read back, and one with `.catch()` passed a bad value as good, so a fallback covered less than it seemed.
  - **Option not taken: taking any zod schema.** Every schema the app has would be usable as it is.
  - **Cost:** the checks are few: a length, a range, whole numbers and a pattern. A rule beyond them goes in a brand's function, and a schema the app shares with other code is wrapped in one, as the receipt room wraps its ids'.
  - [#528](https://github.com/DetweilerRyan/split/issues/528) plans a function that gives a zod schema from a part, so a description stays the one place a shape is said.
- **A brand may take a function.** A type such as `LinkHref` has rules no pattern states, and a function that gives the branded value or null says them all.
- **`.brand()` with no function trusts the checks before it,** as zod's does. One assertion in `value.ts` states it.
- **`.fallback` and `.resolve` give a part with no `.brand` or `.nullable`.** Each speaks of the type it's given, so one said before the type changed would have to be dropped. A review found both dropped without a word.
- **A record throws when it's described with a name no copy takes a write to.** It built, and every write to that part was then refused.
- **A value shows `undefined` unless it has a fallback.** A fallback has no sensible default for every type, and `undefined` in the type makes a caller handle a value that isn't there.
- **`unknown` is for a check that needs another part.** The receipt room's details and prices are checked by schemas that need the room's currency, and that it shares with the Yjs room.
  - **Reopen when:** the Yjs room goes. Those schemas can then be split by part.

## Taking an entry out

- **One kind of removal: it replaces what its phone had heard of the entry and of all inside it, and nothing else.** A value's write follows the same rule. What another phone wrote there without hearing of it stays, and the collection's resolver says whether the entry is in.
  - **Why:** which of an add and a removal made at once should win differs by use, and a value already has a way to say so: `.resolve`. A set gets what people expect of one, and a key that was removed can return, which a map keyed by a date needs.
  - **Option not taken: removal for good,** a flag that never clears and drops what it hides, as the engine first had. It's cheap and final, and no hostile phone can bring an entry back. But an id could never return, and a claim made as another phone took it back was settled by phone id.
  - **Option not taken: add wins everywhere,** as in [Riak's maps](https://docs.riak.com/riak/kv/2.2.3/learn/concepts/crdts) and Automerge (both read 2026-12-23). A record that's removed as someone edits it then returns holding only that edit: an item with a price and no name.
  - **Option not taken: two kinds of removal, for good and hidden, chosen by an option.** A resolver gives the choice with one kind. An entry to restore whole is a boolean part and a `select`.
  - **Cost:** an entry taken out leaves one write that says so, and a list's item its place too, for good.
  - **Cost:** a hostile phone can bring back an entry someone removed, and with it whatever still names its id. That's about the harm of adding a junk one.
  - **Cost:** under `addWins`, an entry that outlasts a removal holds only what was written without hearing of it.
  - **Reopen when:** a use needs an entry that can never return. A removal that never clears would be a second kind of write.
- **In or out is a cell of true and false,** merged as any value's. So removal adds no merge rule: the resolver's answer over those writes is all of it.
- **A removal replaces beneath its entry by what its change saw,** as a write does in one cell. [Delta-state CRDTs](https://arxiv.org/abs/1603.01529) (read 2026-12-23) remove from a map of CRDTs the same way, with one record of what was heard shared by all that's nested.
  - **Not the same: whether a key is there.** In that paper a key is present while anything is stored beneath it. Here an entry's own writes of in and out say, and what's left beneath only votes, so a resolver can keep a removal.
  - **Gap:** a change names at most [64 phones](#keeping-writes-made-at-once). It names those whose word put the entry in or out first, so the entry goes out at its first removal. Where more than the rest of the 64 have written inside it, their writes are left until a later removal, and under `addWins` they keep the entry in. `sharedDocument.test.ts` holds both.
- **A phone's own earlier writes are replaced by stamp, not by change number.** A change that sets a value inside an entry and then removes the entry would otherwise keep the value.
- **A write inside an entry waits for whoever last put the entry in or took it out.** Its change names them among what it saw, though it writes over nothing of theirs.
  - **Why:** a removal replaces a value, the entry is put back, and a third phone writes the value again. That write saw an empty place, so it named nothing, and a copy the removal hadn't reached took it and kept the replaced value beside it. Until the removal came, the old value could show.
  - **They're named before the phones whose writes it replaces,** so the limit of 64 isn't spent on those first. Named in one order with the rest, a removal's phone was the one cut where 64 others had written the value, as a review showed on 2026-12-23.
  - **Gap:** the limit still holds for these alone. Where 64 or more phones have each put one entry in or taken it out at once, a write inside it names the last 64 of them in stamp order, and a copy can take it before the rest. A value one of those had replaced can then show there until that one's change comes. Copies end the same: a review ran 600 such runs with 72 phones on 2026-12-23, and none differed.
    - **Option not taken: refusing a write that would wait for more than 64.** It would stop honest phones writing inside an entry until someone settled it, which a hostile phone could keep from happening.
  - **Cost:** a change inside an entry names a phone or two more, and waits for them.
- **What's left inside a removed entry counts as a write that put it in.** Under `addWins`, an edit made without hearing of the removal would otherwise be stored and never shown.
  - **The same holds one entry down.** A removal of the entry above replaces an inner entry's own word that it's in. What's left inside the inner one then stands against that removal: its collection's resolver is given one of each. With no vote at all the inner entry would be out under any resolver, and the outer would come back empty around an edit nobody could see.
  - **Cost:** under `addWins`, a write stored inside an entry that nothing ever put in shows it, in a map or a sorted set, whose entries need nothing else to be listed. A list's item also needs a place, and a set ignores what's beneath a member, so in neither does it. Only a phone writing with no description makes such a write, and it could as well add the entry.
- **A set's member is in by its own writes alone.** It holds nothing, so anything stored beneath one was put there with no description, and doesn't speak for it.
- **Putting an entry in replaces as a removal does,** so one put back starts again. Otherwise what a removal's phone hadn't heard would come back with it, long after.
- **A set's default is `addWins`, and `removeWins` is a list's, a map's and a sorted set's.** A member has nothing inside it to lose, and [Riak](https://docs.riak.com/riak/kv/2.2.3/learn/concepts/crdts) and Pekko's `ORSet` resolve a set so (read 2026-12-23). An entry of the others holds parts, and one that returned would be half filled.

## Lists

- **One add of an id keeps its place: the first in stamp order.** Ids are random, so two adds of one id need a bug, a hostile phone, or a module that names entries itself, as the receipt room's seed names items.
  - **Option not taken: keeping the last.** A repeated add then hid every item.
- **Items in a ring, or put after one in a ring, list last,** started from in the order of their ids. So one may list before the item it was put after, the same on every copy. No honest phone makes one. A hostile one could otherwise hide every item.
- **Items put after the same one list by phone id.** A phone adds an item after the last its list has held, so such items were added at once.
- **A new item goes after the last the list has held, in or out,** so it's last whatever else is put back.
  - **Option not taken: after the last one shown.** An item taken out keeps its place, so one put back later could land behind the new item.
- **A change that puts an item after another waits for that one,** by naming who placed it among what it saw. A copy then never holds an honest item without the one before it, and an item never shows in one place and then another.
- **An item put after one the list doesn't hold lists last,** with those after it, and before any ring. Only a phone that doesn't say what it saw makes one.
  - **Option not taken: leaving it unlisted until the one before it came.** A hostile phone whose id sorts first could then give an item a second place after an id nobody holds, and hide it and every item after it for good: `insert` refused them as already in, as a review showed on 2026-12-23.
  - **Cost:** such an item moves when the one before it does come.
- **Nothing puts an item at a chosen place.** Items put after the same one list by stamp, phone first, since [no clock is shared](#no-clock-that-phones-share). One put after an item that already has another after it then lands behind that one and all that follow it, unless its phone's id happens to sort first.
  - **Option not taken: `insert` with a place,** which was built and taken out. On 2026-12-23 its tests passed for a phone whose id sorted first and failed for two that didn't.
  - **Reopen when:** a use needs it. It takes either a count stored with each place, which a hostile phone can run to its end, or the item to its right as well as its left, as Yjs stores. [#528](https://github.com/DetweilerRyan/split/issues/528) has it.
- **Nothing moves an item.** Nothing needs it yet, and it rests on the same choice.
- **An item put back in writes no new place.** The first place in stamp order wins, and a stamp orders by phone before time. A second place from a phone whose id sorts first would move the item on every copy.
  - **So with the items of a list inside an item that's put back.** A removal leaves their places, and filling the item again gives a place only to those that never had one. Given places again, they showed in one order when a phone whose id sorts first put the item back and in another otherwise, and two phones could put two of them after each other, in a ring, as a review showed on 2026-12-23.
  - **Cost:** an item put back shows the inner items it held before in their old order, whatever order it's given them in, and then the new ones.
- **Of the writes a change waits for, the one that placed the item before is named first,** ahead of any entry's word that it's in. It's one name, so the limit of 64 never leaves it out, and an honest item never lists without the one before it.
- **An entry's key carries a prefix,** since an id may be `__proto__`, which zod drops from a record.
- **A set's member is stored under the JSON that writes it.** `1` and `'1'` are then two members, and a key reads back as its value.
  - **One that wouldn't read back as itself is refused,** by a set and by a map: an infinity, which JSON writes as null, or a key whose brand gives something new each time. Stored, it never showed, while the map's `at` and `remove` still found it, as a review showed on 2026-12-23.
- **A set lists its members by value:** false before true, then numbers by size, then text by code units.
  - **Option not taken: the order of the keys as stored.** JSON puts a quote after text, so `'New York'` listed before `'New'`, and 10 before 2.
  - **Option not taken: a locale's order.** `localeCompare` sorts differently on two phones, so two copies would show differently.

## Maps and sorted sets

- **Neither stores an order.** A map lists by its keys and a sorted set by what each item shows, both worked out on reading. Two phones that each put an entry in then can't disagree on where it goes, and nothing is added to what merges: both are entries that are in or out, as a set's members are.
- **A sorted set is the answer to an order that changes,** which [a list can't give](#lists). An item's place is a value it holds, merged as any value is.
  - **Cost:** every read of a changed set sorts it, and its function runs for each item.
- **A map lists by its keys' own values,** as [a set lists its members](#lists), for the same reasons.
- **A map's `set` writes an add,** which replaces what its phone had heard under the key. Setting a key then means the same whether or not it's in: the entry is what `set` was given.
  - **Option not taken: `set` refusing a key that's in,** as a list's `insert` does. A map's use is to say what's under a key.
  - **Cost:** two phones that set one key at once each fill it, and each part inside resolves on its own. A part only one of them gave shows beside the other's values.
- **A sorted set sorts numbers before text, and one that isn't a number last of the numbers.** A sort shows the same on every phone only if its comparison orders every pair one way, so it has to.
- **An item whose function throws, or gives neither a number nor text, sorts after all the rest.** The type refuses such a function, but a cast lets one by, and so does a part of unknown shape that a phone filled with no description. Left alone, a read of the whole set threw for one such item, and two copies of one state listed six items with objects for ranks in two orders, in a review on 2026-12-23.
  - **Option not taken: throwing a named error.** Anyone with the document's link could then stop every phone reading the set, with one stored value.
  - **Gap:** nothing checks that the function reads only the item. One that read a clock, or a locale's order, would show differently on two phones.
  - **Two that are both without end compare as equal, and go by id.** Their difference is not a number, so a comparison by subtracting left them in the order each copy happened to store them: two copies showed them differently in a test, on 2026-12-23.
- **A map shows `{ key, value }`, and a reader matches a list's items by `key` as well as `id`.** After a whole state arrives, a map's entries would otherwise be matched by place, and those after a key that was added or removed would each come back new.
  - **Option not taken: a map showing a plain object by key.** A key of `__proto__` can't be held in one safely, a number key reads back as text, and a reader would have nothing to order.
  - **Option not taken: a `Map`.** A reader can't freeze one, and compares one by identity alone, so it would be new on every change.

## A reference to something removed

- **No part refers to another.** A set of ids names entries held elsewhere, and the part that holds both hides one that's gone, in its `select`.
  - **Why:** a reference has to say where its target lives, which is knowledge of its surroundings. zod handles a rule across two fields the same way, on the object that holds both.
  - **Option not taken: a link part,** as the engine first had, which named two tables and hid a link to a removed row. It was the one part that couldn't be composed.
  - **Option not taken: leaving it to each screen.** Every reader would have to check.
  - **Cost:** a claim by someone who was removed stays stored until an edit clears it, and a caller can forget the filter. A merge test's `always` rule catches that, as the receipt room's does.
  - **Reopen when:** a description has several such relations. A ready-made helper for the filter is then worth having.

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

## Keeping writes made at once

- **A cell keeps each write made without hearing another,** and a rule picks which to show. The rule then can't affect what copies store, so a wrong one can't leave them different.
  - **Option not taken: keeping only the write that shows.** A part couldn't then choose how it resolves.
  - **Cost:** a harder engine, and about 1% in size, [below](#measurements).
  - **Risk weighed:** that the harder engine makes a leaky abstraction, one that breaks the practices production CRDTs rest on.
- **A whole state needs no record of what was replaced.** A copy that has heard a write and doesn't hold it has replaced it. This is how [delta-state CRDTs](https://arxiv.org/abs/1603.01529) keep such sets.
- **A change names what it replaces as a version,** one count for each other phone with a write there. Its phone had heard that many of their changes, so it never claims too much.
- **At most 64 phones in one change.** A hostile phone could leave thousands of writes of one value, each under a new id. Without the cap, the next write would be too large to record. With it, each write clears up to 64.
- **No cap on how many writes a cell keeps.** Say it's two, and one copy holds writes 5, 6 and 7, so it drops 5. Then write 8 replaces 6 and 7, and that copy holds only 8. A copy that heard 8 before 5 holds both.
  - **Cost:** a hostile phone can grow a document without end, as it could by adding entries.
- **Different writes that share a stamp pick the larger as stored, in JSON with sorted keys,** so storage that reorders keys changes nothing.
- **Two changes under one phone id and number leave copies different for good.** Each copy takes the one it hears first, and their versions then match, so neither asks again. [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) describes it in section 2.3.1. A whole-state merge makes them agree, by dropping both writes. Phone ids are random and never reused, so this needs a bug or a hostile phone.

## What a hostile phone can't do

On 2026-12-18 an independent review of [#461](https://github.com/DetweilerRyan/split/pull/461) reproduced three failures that honest phones can't cause, and a second found two more. Each rule here answers one.

- **A write is named by its phone, its change's number and its place in the change.** This is how [delta-state CRDTs](https://arxiv.org/abs/1603.01529) name writes.
  - **Option not taken: a tick that says which of one phone's writes was later.** A phone may set a tick to anything, and the same changes then left two copies different, with nothing more to sync.
- **A whole state is refused unless a copy could hold it:** in each cell one write for each phone, in stamp order, each from a change its version counts; each place from one too; each entry under a key a write could name; no node or entry that holds nothing; and nothing nested deeper than a path reaches. The same paper's merge gives one answer in any order only when what a copy has heard covers what it holds.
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
- **Grow a document to Convex's limit,** with entries or with writes of one value. A flood of one value clears 64 writes at a time.
- **Move a list's item,** with a second place for it from a phone whose id sorts first: [the first place in stamp order wins](#lists). After an id the list doesn't hold, the item and those after it go last. No part writes a second place, so this takes a phone writing with no description.
- **Bring back an entry someone took out,** by putting it in again.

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
- **A format's number rises whenever an older app would misread what a newer one stores,** though the layout were the same. An app shows a tagged object where a newer one shows a date, or a table where a newer one holds a tree. The format is 5, and a room stored in an earlier one isn't converted: old rooms are let go, as alpha allows.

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
- **A URL is held as text, not as a `URL`.** Nothing can freeze a `URL`, and everything that reads a copy shares its values. [The types guide's sidecar](../../../docs/engineering/types-and-schemas.meta.md#values-with-rules) has why one makes poor data anywhere.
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
- **A copy in use isn't an edge.** [The types guide](../../../docs/engineering/types-and-schemas.md#codecs) says an edge holds a value's encoded form, and a copy's edges are what `storable` gives. The guide says so in one line that points here.
  - **Option not taken: leaving that line out.** A session that read only the guide would turn a date to text before writing it.
  - **Option not taken: naming `Stored` in the guide too.** The readme already says to take it at an edge, and the guide points there.

### What it costs the server

- **The server needs `Temporal`.** `convex/rooms.ts` imports the polyfill first. Without it `held.ts` still loads, since it names `Temporal` only when it reads or writes a value. `receive` would then take no change that holds an object, as if it couldn't read it, and `storable` would throw.
- **Reading a tag costs more than reading text,** most on the polyfill, which the server and iPhones use. In a review in December 2026, a 978 KiB state of 20,000 `Temporal.Duration` tags took 751 ms to load, where the same state took 10 ms before a tag was read. Only a hostile phone makes one, and one can already stop a room's writes by filling it to Convex's limit. The cost is left as it is: [#506](https://github.com/DetweilerRyan/split/issues/506) has append-only writes, where a write never loads the room.
  - **Option not taken: a server that merges without reading values.** It gives the engine two ways in.
  - **Option not taken: a limit on the tags in one value.** It doesn't bound a state's.

## How a value resolves

- **A value resolves with `either` unless it says otherwise.** Every value of the receipt room chose it, and each part comes with defaults.
  - **Option not taken: no default,** so that each description says how its value resolves, as #470 first decided. It made an author face that `either` is chance. In practice the same line was written each time.
  - **Option not taken: no resolver at all,** the module always picking, as Yjs does. It would close off [the newest write winning](#room-for-the-newest-write-to-win).
  - **Cost:** that `either` is no better than chance is said in the readme, and no longer in each description.
- **The ready-made resolver is `either`, not "latest".** With [no tick](#no-clock-that-phones-share), nothing says which of two writes made at once is later. A name that claimed it would mislead.
- **Any caller may write its own resolver.** A resolver never changes what's stored, so the worst a bad one does is show differently on two phones, which a merge test catches.
  - **Option not taken: only a ready-made list.** Each new rule the receipt needed would mean a change to a shared utility.
  - **Option not taken: a custom one only through a marked door that requires a merge test.** Lint already requires a merge test beside anything that describes a shared document.
- **A resolver gets its writes in every copy's order.** A stored value's writes aren't always held in that order, and a resolver that reads position, as `either` does, would otherwise show differently on two copies. `writtenIn` sorts them.
- **A resolver gets only writes that pass the checks.** It then has one type to handle, and a broken phone's write can't win.

### Room for the newest write to win

Nothing is built for this. A use may come that needs the newest write to show, and this module should support both. Two things here leave room for it, and a change should keep both:

- **A resolver is given its writes in an order, and takes no stamp.** A value that asked for ticks would get its writes ordered by tick, then phone. "Latest" is then the last one, with no change to what a resolver is.
- **The choice is each value's.** A description names how a value resolves, so one value can use ticks while the rest don't.
- **What ticks would need:** a counter stored with each write, so a new stored format, and an answer to a phone that claims a huge one, which wins every conflict after. [No clock that phones share](#no-clock-that-phones-share) says why it has none.

## Actions

- **Each part comes with the actions that write it, and a caller adds more to any part.** Nothing else writes, and copies send the writes.
  - **Option not taken: typed writes alone, with the receipt room's `switch` the only list of edits.** A change could still skip the action.
  - **Option not taken: sending the action, to run again on every copy.** That needs a server in charge.
- **An action's check is a courtesy,** [#470](https://github.com/DetweilerRyan/split/issues/470)'s rule 10. It wasn't chosen on its own. It follows from copies merging as equals: a rule each phone checked can break when their changes merge, as research on local-first invariants finds.
- **A caller's actions are a function of the part they act on,** `.actions((part, read) => ({ … }))`. TypeScript infers that form in full.
  - **Option not taken: a table of functions that each take it first.** TypeScript couldn't type the first parameter, and every action needed an annotation.
- **An action gives writes, and `.on(copy, phone)` records them.** So one action can call another part's and join the writes, and all of them are one change.
- **A call names the copy and phone first, then the action.** The actions are then made for one place in one copy, with no lookup by name at run time, which [least power](../../../docs/engineering/code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job) ranks last, for when nothing weaker works.
- **An action reads the copy as it was before its own writes.**
  - **Option not taken: giving each write the copy the last one left.** Every action would then record as it went, and one that refused late would have to undo.
  - **Cost:** two inserts of one id in one action both pass the list's check. The receipt room keeps its ids apart itself.
- **Gap: an action can give a write built by hand,** to any path, since writes are plain objects.
- **Gap: the lint rule for merge tests can be passed by** a re-export of `shared`, a `.ts` extension or double quotes in the import, or a `select` or an action added in another module to a description it imports.

## What a part shows

- **A value with one right way to be seen goes inside a description, in a `select`,** such as "Bob 2" or an amount in the room's currency. One screen's question, such as what Ana owes, stays outside.
  - **Option not taken: all of them inside.** A receipt's rules change with the receipt, and a screen's question with the screen. Nothing needed general machinery for screens' questions.
  - **Option not taken: all of them beside the description.** "Bob 2" and the currency rule would then be written again in every reader, and a description would hand back an amount nothing had checked.
- **A `select` is a plain function that keeps nothing itself.** A reader compares its result with the one before, [below](#where-identity-is-kept).
  - **Option not taken: helpers that remembered what was made of each item,** `keeper` and `listKeeper`, told everything an item's result was made from. Leave one thing out and a stale value showed. That handed the module's bookkeeping to its caller.
  - **Option not taken yet: a proxy that tracks what's read.** A proxy sees reads of what it wraps, and not what a closure captured. The number in "Bob 2" is worked out from everyone's names, outside what builds Bob, and closed over. A proxy wouldn't see it read, so Bob would go stale: the same fault, with no list to look at. Comparing the result has nothing to declare and nothing to track, so nothing can be left out. React's answer to captured values was a compiler, since only the source shows them. MobX and Vue, which are built on proxies, each document this as a pitfall, and Vue lints for it.
    - **Least power doesn't rule one out.** It ranks constructs and forbids none: a proxy is warranted where it makes a deep module deeper with no leak.
    - **One can still be added beneath this,** as a way to skip building an item whose reads it can all see, with the comparison as the net. Nothing a caller writes would change.
  - **Cost:** on a room of 200 items that 20 people all claim, building everything took about 4.2 ms a change, against 2.5 ms with the helpers, on a loaded machine on 2026-12-19. That's before the comparison, which isn't measured.
  - **Cost:** a price is checked again on each change, where #470's rule 1 says once. The receipt room did the same before it was built on this.
- **Any part takes a `select`, not only the whole document.** A part's own way to be seen then goes wherever the part does, and it's worked out again only when what the part stores changed.
- **It's named `select`, not `show` or `transform`.** A selector is what Redux and Zustand call what derives a screen's reads. zod's `transform` changes data as it's parsed, and here nothing stored changes.

## Readers

- **A reader for each document, and what a part made of a stored node shared by all.** A reader remembers one document's last result. Kept on the description, two open documents would each wipe the other's. What a part makes of a stored node depends only on the two, so every reader and every action shares it, and it's held only while both are.
- **It rests on what merges keeping stored objects.** Recording a change, and receiving single changes, keep a node, an entry or a value's writes as the same object until one changes. Where that doesn't hold, such as after a join with a stored copy, a reader compares instead.
- **A part named as something every object inherits, such as `constructor`, reads as any other.** One threw when read.

## Where identity is kept

- **A reader keeps what shows the same, by comparing.** When a stored node is new, it compares what it shows with what it gave before, and gives the earlier object again when they hold the same. That's done part by part, down through every list and plain object, and through what a `select` gives.
  - **Why:** the store joins its copy with the one the device stored after each edit and each pull, and the join rebuilds every node both hold. On 2026-12-19 every person and item came back new on every save, though equal.
  - **Why here:** it covers every way a copy is made, touches no merge code, and makes "shows the same, so is the same object" true whatever the engine does.
  - **Option not taken: the engine's merge keeping an entry a join didn't change.** It fixes the cause, but adds a comparison of every write both copies hold to each merge, in the code that once lost unsent edits, as [#461](https://github.com/DetweilerRyan/split/pull/461)'s fourth review found.
  - **Option not taken: the store skipping the join when the stored copy adds nothing.** It covers a save, and not a whole state from the server or another tab.
  - **Option not taken: leaving it to callers to project and memoise.** They do, for what they build: one screen's question is that screen's to keep stable, with a shallow comparison. But a shallow comparison can't see through a list of new, equal objects, so what's beneath a caller has to be stable first. Redux's and Zustand's guidance on selectors assumes that, and TanStack Query's `replaceEqualDeep` does this same comparison when data arrives, so its callers needn't.
  - **Option not taken: Immer.** It keeps what a draft's writes didn't touch, by watching the writes. Here nothing is written: two trees arrive that were built apart and hold the same, which Immer doesn't compare.
  - **Cost:** a comparison of all a document shows, on each change. It isn't measured.

### How a list's items are matched

- **By `id`, when every item of both lists has a text or number `id` of its own and no two in a list share one.** Otherwise by place. Every item a list shows has an id already, so it's the module's own notion of identity carried one step further, and a caller says nothing. Redux Toolkit's entity adapter builds its ids in the same way.
  - **Option not taken: by place alone,** as TanStack Query's `replaceEqualDeep` does, read from its source. Delete the first of 200 items and each of the rest was compared with what stood in its place before, matched nothing, and came back new. A second phone's item can also land before the end, since items added at once list by phone id, so a merge shifts a list as a matter of course.
  - **Option not taken: a screen keying its rows.** React's `key` reuses the row's elements, but the row still runs again, since its item is a new object. #470's rule 3 has "React code never compensates".
  - **Option not taken: a `select` saying what identifies an item.** It's explicit, as React's `key` and Solid's `<Key by>` are. But it asks the caller for something so the module can keep its promise, which is what `keeper`'s lists did.
  - **Gap:** an item under a new id loses its unchanged parts, where matching by place kept them. Falling back to the item in its place would keep them. Not run.
- **Option not taken yet: reads driven by what a change wrote,** with no comparison of a whole list. Yjs's events, Automerge's patches and Replicache's watch all work so, and [#470](https://github.com/DetweilerRyan/split/issues/470) records it. What stands in its way here:
  - **Not every change arrives as writes.** A whole state, a join with the stored copy on each save, and a load from storage arrive as a finished state. Those still need a comparison, which has to match by `id`, so matching is the part of it needed either way.
  - **What's written isn't always what changes on screen.** A write can lose to one made at once, a change can wait for an earlier one, and removing a person hides their claims. The engine would have to report what took effect.
  - **A `select` works across items.** Renaming Ana can change the number after Bob's name. To update what's shown from what changed, the module would need to know what each shown thing is made from, which comparing the result spares it.
  - **A list is put in order again whenever it changes.** Dropping the reader's pass leaves that.

### An object in two places

- **A reader gives back a `select`'s own object, or list, when it kept nothing of the earlier one in it.** A fresh read has one object where a `select` gave one in two places. Rebuilt once for each place, it came back as two that held the same. Now one that's wholly new stays one object, and nothing is copied.
  - **Cost:** one that's partly new is still rebuilt for each place. The readme asks for a tree.
  - **Option not taken: recording each object rebuilt in one comparison,** so a second place gets the first's result, as `structuredClone` does. It covers every case, and a value that holds itself. It costs an entry for each object on every read, for a case no caller has.
  - **Option not taken: asking for a tree, and no more.** Immer does: "no object should appear twice in the tree". So does Mutative.
- **Only a `select` can make one.** What a copy stores has been through JSON, so it can't hold one object in two places.

### What the comparison takes care over

Each of these was a case where a reader gave something a fresh read doesn't, found by the reviews [below](#how-it-was-checked) on 2026-12-19. Each has a test that fails without it. None could be reached from the receipt room but the key order.

- **`Object.is`, not `===`.** A reader gave `0` where a fresh read gives `-0`.
- **A list with a gap isn't kept where the new one has a value.**
- **An object keeps the new one's key order.** In the receipt room the earlier order took two phones adding a person under one id, which honest phones don't.
- **An object is compared part by part only when its own listed keys and their values say all of it.** One that differed only under a symbol or a hidden key was kept, and an object with a prototype came back for one with none.
- **A list is compared item by item only when it's a plain one.** A reader gave an earlier pattern match's `input`, dropped an extra key, and gave a plain list for a class's. A list with no prototype threw.
- **An object with a getter is compared by identity.** A getter came back as a plain value.
- **Gap:** a list a `select` makes with a gap of millions of places is walked place by place, and one of 2 to the 32nd ran a test's worker out of memory on 2026-12-23. Nothing read from JSON has a gap.
- **Gap:** a value that holds itself runs out of stack on a second read. Freezing ends on one; comparing doesn't. The readme forbids one, and nothing read from JSON can. Recording each pair compared would fix it.

### A date or a URL

- **A reader keeps a date or a time that's the same one.** A shared document [holds each as what it is](#dates-and-times), and a copy read from storage, or sent whole, makes each anew.
  - **Option not taken: the receipt room storing text, and its `select` making each date.** A reader can't look inside one that a `select` made, so each was a new object on every change.
- **A reader compares no `URL`, and no `select` makes one.** [The types guide's sidecar](../../../docs/engineering/types-and-schemas.meta.md#values-with-rules) has why a `URL` makes poor data.
  - **Option not taken: a reader that kept a `URL` a `select` made,** when it said the same as the one before. It was built and taken out with the `URL`.

### Everything a reader gives is frozen

- **Each list and plain object in what a reader gives is frozen, at any depth, always.** Readers share what they give: a stored node shows as one object to every reader of a description, and to every action that reads. A change to it in place would show to them all. Immer freezes all that `produce` gives, in production too since its version 8, and Redux Toolkit with it. The types already say readonly, and this makes the value agree.
  - **Option not taken: freezing a rebuilt part only when a `select`'s was,** so a reader's result matched a fresh read in this too. It's the least change that makes the promise exact. But whether a change in place threw or went through then hung on chance.
  - **Option not taken: saying it may or may not be frozen.** TanStack Query doesn't freeze.
  - **Cost:** one pass through what a reader hasn't frozen before. It remembers what it froze, so a part given again isn't gone through again. It isn't measured.
- **What a part makes of a stored node is frozen when it's made,** not when a reader gives it. An action reads the same objects, and would otherwise be given one frozen or not by whether a reader had got to it.
- **What a `select` gave is frozen,** though the caller made it. Immer does the same to what a producer returns.
- **A value an `unknown` part shows is frozen in the copy,** since the part gives the stored object itself. The engine builds a changed copy and never changes one in place. On 2026-12-19 a reviewer ran it on copies frozen all through, 1,500 generated runs, and it never failed.
- **A value that isn't plain can't be frozen** to any effect: freezing a `URL` doesn't stop its setters, which is one reason a document holds none.

## How it was checked

### When a document became a tree of parts

On 2026-12-23, before any review:

- **Against the room it replaces.** The earlier engine, description module and receipt room were restored beside the new, and both rooms given the same generated edits and syncs on three phones. With claims resolved as before, by `either`, they showed the same after every step of 10,000 runs from a filled room and 5,000 from an empty one: 201,300 comparisons, and the same edits refused. Every kind of edit was made over 3,200 times.
- **With a set's own default,** the one difference was the one meant: a claim made as another phone takes it back now stays.
- **Sixteen bugs planted by hand in the new rules:** twelve failed a test, one showed a rule no test held to, which has one now, and three changed nothing a test could see.
- **The merge tests compare every copy with a second model of the tree** in `plainDocument.testing.ts`, which works out what's kept from what each phone had heard: the same writes at every place, entries' in and out among them, after every step.

### The reader, in the module before

The reader's comparison, matching by id and freezing came over unchanged from `sharedDefinition.ts`, where a `select` was called `show`. Four independent reviews on 2026-12-19 checked them there. The last three each judged the receipt room safe to build screens on.

- **Against the room it replaces.** Each of the first three rebuilt the earlier receipt room from the diff and compared it with this one, over generated runs of three phones:
  - 5,000 runs with hostile writes, every kind of sync, reloads and compaction, with no stale read and no two copies that showed differently;
  - 6,000 runs, 73,420 steps, against a fresh read, a reader for each phone, and one reader given every phone's copies in any order;
  - 5,500 runs, 106,358 reads of one reader given every phone's copies forwards and backwards, with key order compared, and no difference.
- **The reader's promise alone:** a generated test over 35,000 runs found two kinds of value a reader got wrong, and no other: a list that carries more than its items, and an object with a getter. Both are [above](#what-the-comparison-takes-care-over).
- **Matching by id, `show`'s own object and freezing:** 43,000 generated runs on a `show` reader, 9,000 through the engine, 4,500 on the receipt room, and 20 planted bugs. Two lived, and each has a test now: an id missing or shared in the new list only, and a part frozen on top and not inside.
- **The engine costs more than a reader.** On the largest test room, on a loaded machine, a reader took 6 to 7 ms for a change, an edit 15 to 18 ms, and the join with the stored copy on each save about 93 ms. The join predates this module.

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

- **Room sizes as a tree of parts,** on 2026-12-23, against the same rooms in the format before. A claim is now a member of its item's set, where it was a link named by both ids:

  | Room                                      | Tables and links |   Parts |
  | :---------------------------------------- | ---------------: | ------: |
  | 8 people who each claim all of 30 items   |           34 KiB |  31 KiB |
  | 20 people who each claim all of 200 items |          465 KiB | 375 KiB |
  | 40 people who each claim all of 200 items |          878 KiB | 681 KiB |

  In the last, on a quiet sandbox, recording an edit took 7 ms, merging a whole state 46 ms, and a fresh read 7 ms.

- **Keeping writes made at once** costs about 1%, measured before ids and stamps were shortened.
  - **The worst case measured:** 8 people who each rename all 30 items at once take 30 KiB, from 18, until someone writes those names again.
  - **With 20 people and 200 items,** an edit went from 8.4 to 9.1 ms, and a whole merge from 40 to 48 ms.
