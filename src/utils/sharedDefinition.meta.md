# Shared definition: reasons

The reasons for [the shared definition](sharedDefinition.readme.md), as it stood on 2026-12-19. [#470](https://github.com/DetweilerRyan/split/issues/470) holds the owner's decisions and the rules they led to, by number. This file cites them and doesn't repeat them.

## Why it exists

The owner, in a Claude Code session on 2026-12-17: "SharedView does not accept domain generics. it allows for invalid state to be stored. therefore, selectors like shownPeople need to use zod schemas and the like to parse and validate state on every read. anytime the room document chagnes the shown\* selectors will all return new objects even when their contents haven't changed." Then: "i'd prefer that the sharedDocument utility be inspired by zod and how zod schemas are composed of other zod schemas."

## What it answers

- **TypeScript infers every type from a description,** which #470 listed as an open question to check first. `sharedDefinition.test.ts` checks it: branded ids survive, a link or an action takes only ids of its own tables, and a misspelt name fails the type check in a read or a write. No caller writes a type.
- **Rule 1, check once.** A stored value is checked and resolved the first time it's read. A test counts the checks.
- **Rule 2, never show a value that fails its checks, and keep it.** A test reads a stored value that fails, and finds it still stored.
- **Rule 3, the same object for what didn't change.** Tests cover a row, a table's list, the tables, the values, the parts of a value and the whole document. In the receipt room they cover a person and an item, at the store, across a save.
- **Rules 7, 8 and 11.** A value's description names how it resolves. A resolver gets values only, so it can't change what copies hold.
- **Rules 9 and 10.** A part's actions are the only way to write, and copies send the writes.

Rule 5, that one change touches one thing, isn't met: a person joining still changes every item, since each item lists everyone's claim.

## Choices the session made

- **A separate module, not a change to `readCopy`.** `readCopy` and `record` stay. A definition's actions call `record`, and the merge tests use both. No other module outside tests calls either.
- **`resolve` has no default,** the owner's decision: "latest being a prebuilt one that can be used (but not by default)".
- **The ready-made resolver is `either`, not "latest".** The owner's "drop the tick" on 2026-12-18 left no way to say which of two writes made at once is later. A name that claimed it would mislead.
- **A resolver gets its writes in every copy's order.** A stored value's writes aren't always held in that order, and a resolver that reads position, as `either` does, would otherwise show differently on two copies. `writtenIn` sorts them.
- **A resolver gets only writes that pass the schema.** It then has one type to handle, and a broken phone's write can't win.
- **A description is opaque:** a value's is one function, `shown`. A value's type then appears in one place, so a table of descriptions of different types needs no cast, and nothing outside can skip the check.
- **Two lines disable a lint rule in `mapped`.** TypeScript can't build a mapped type key by key, so one function states the result's type. The type tests check what callers get.
- **A reader for each room, and what a stored row shows shared by all.** A reader remembers one room's last result. Kept on the description, two open rooms would each wipe the other's. What a stored row shows depends only on the row, so sharing it is safe.
- **It rests on the shared document keeping stored objects.** `record`, and `receive` of single changes, keep a row or a value's writes as the same object until one changes. Tests in `sharedDocument.test.ts` pin that for rows. Where it doesn't hold, such as after a join with a stored copy, a reader compares instead: [Where identity is kept](#where-identity-is-kept).
- **Links aren't kept between copies.** A link is looked up when asked for, so `links` closes over its copy. Keeping it would need the document to say which links changed.

## The owner's decisions

In the same session on 2026-12-18, each answering a question the session put with its precedent in other libraries and how the repository's design principles read on it:

- **Values worked out from others:** "go with C". One with one right way to be seen, such as "Bob 2" or an amount in the room's currency, goes inside a description. One screen's question, such as what Ana owes, stays outside. The other choices were all inside, and all beside. `show` is this.
- **Actions:** "A". Each part of a description defines the actions that reach it, as plain functions that give typed writes. Nothing else writes, and copies send the writes. The other choices were typed writes with the receipt room's `switch` kept, and sending the action to re-run on every copy, which needs a server in charge.
- **An action's check is a courtesy,** rule 10. Asked with the question above, the owner answered only "A". The session built on it, since it follows from copies merging as equals, and research on local-first invariants says the same: a rule each phone checked can break when their changes merge.
- **The ready-made resolver stays `either`,** and ticks must stay possible: "go with A now. in the future there may be a user inspired usecase where a last write wins resolution is needed and we'll therfore want to have ticks. although it doesn't need to now, this shared document module should support both apporaches."
- **Custom resolvers:** "any caller may write its own resolver". A resolver never changes what's stored, so the worst a bad one does is show differently on two phones, which a merge test catches.

### Keeping ticks possible

Nothing is built for this. Two things in this version leave room for it, and a change should keep both:

- **A resolver is given its writes in an order, and takes no stamp.** A value that asked for ticks would get its writes ordered by tick, then phone. "Latest" is then the last one, with no change to what a resolver is.
- **The choice is each value's.** A description names how a value resolves, so one value can use ticks while the rest don't.

What ticks would need, when a use asks for them: a counter stored with each write, so a new stored format, and an answer to a phone that claims a huge one, which wins every conflict after. [#461](https://github.com/DetweilerRyan/split/pull/461)'s sidecar says why the tick was dropped.

## How actions and `show` are shaped

- **A part's actions are a function of the row or document they act on,** `actions: (one) => ({ … })`, not a table of functions that each take it first. TypeScript infers the first form in full. With the second it couldn't type the first parameter, and every action needed an annotation.
- **A call names the copy and phone first, then the action:** `rows.people(copy, phone, id).rename(name)`. The actions are then made for one row, with no lookup by name at run time, which [least power](../../docs/engineering/code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job) ranks last, for when nothing weaker works.
- **The receipt room keeps `RoomEdit` and a `switch` over it,** which names the action for each kind of edit. The merge tests make edits as data, and the union is what makes the type check fail for a kind of edit with no test. The `switch` holds no logic.
- **A row's action gives one write, and to its own row only.** Anything wider is the document's.
- **Adding a row is a document's action,** where the owner's choice had "the people table defines `add`". Adding a person needs every person's colour, which only the document sees. A table has no description of its own to hold an action.
- **The receipt room describes its details and an item's fields as `z.unknown()`,** and checks them in `show`. Their schemas need the room's currency, and are shared with the Yjs room in `roomSnapshot.ts`. Their names are still typed, so a misspelt write fails. Splitting those schemas by field waits until the Yjs room goes.

## Where identity is kept

A reader keeps what shows the same, by comparing. When a stored row is new, it compares what the row shows with what it gave for that row before, and gives the earlier object again when they hold the same. A value is compared the same way, part by part.

The owner agreed to this on 2026-12-19: "i agree with your recommendation". It covers what `show` gives too. The session had offered three places for it:

- **The engine's merge,** keeping an entry a join didn't change. It fixes the cause, but adds a comparison of every write both copies hold to each merge, in the code that once lost unsent edits ([#461](https://github.com/DetweilerRyan/split/pull/461)'s fourth review).
- **The store,** skipping the join when the stored copy adds nothing. It covers a save, and not a whole state from the server or another tab.
- **The reader,** which was chosen. It covers every way a copy is made, touches no merge code, and makes "shows the same, so is the same object" true whatever the engine does.

The owner also asked whether callers should project and memoise for themselves. They do, for what they build: one screen's question is that screen's to keep stable, with a shallow comparison. But a shallow comparison can't see through a list of new, equal objects, so what's beneath a caller has to be stable first. Redux's and Zustand's guidance on selectors assumes that, and TanStack Query's `replaceEqualDeep` does this same comparison when data arrives, so its callers needn't.

Immer wasn't used, though the owner asked: "would using immer help or would using immer's proxy object as inspiration help?" Immer keeps what a draft's writes didn't touch, by watching the writes. Here nothing is written: two trees arrive that were built apart and hold the same, which Immer doesn't compare.

What it costs: a comparison of each row whose stored object is new, once. After a save that's every row. It isn't measured.

### Why `show` keeps nothing itself

`show` first took helpers, `keeper` and `listKeeper`, that remembered what was made of each row, and were told everything a row's result was made from. Leave one out and a stale value showed. That handed the module's bookkeeping to its caller. They're gone: `show` is a plain function, and a reader compares its result with the one before.

The owner's part in it, on 2026-12-19:

- **Least power ranks constructs, and forbids none.** The session had written here that a `Proxy` to track reads was ruled out. The owner: "the lest-power principle never forbids any any construct, it just ranks them in order of complexity. if a Proxy enables a deep module to be deeper and better encapsulates an abstraction without leaks then it is warrented."
- **The likeness to React's dependency arrays:** "reacts deps array for useEffect (useMemo, useCallback, ect.) and it's accompanying lint rule to catch undeclared values captured in it's closure is very similar to this problem we're facing. the react team decided the problem was pervasive enough that it invested years into building their own compiler. maybe going with a proxy oursevles is warrented?"
- **Comparing the result, chosen:** "that sounds good", to the session's case for it over a proxy.

Why not a proxy, for now. A proxy sees reads of what it wraps, and not what a closure captured. The number in "Bob 2" is worked out from everyone's names, outside what builds Bob, and closed over. A proxy wouldn't see it read, so Bob would go stale: the same fault, with no list to look at. React's answer to captured values was a compiler, since only the source shows them. MobX and Vue, which are built on proxies, each document this as a pitfall, and Vue lints for it. Comparing the result has nothing to declare and nothing to track, so nothing can be left out.

What it costs. On a room of 200 items that 20 people all claim, building everything took about 4.2 ms a change, against 2.5 ms with the lists, on a loaded machine, before the comparison, which isn't measured. A price is checked again on each change, where #470's rule 1 says once. The room before this did the same.

A proxy can still be added beneath this, as a way to skip building a row whose reads it can all see, with the comparison as the net. Nothing a caller writes would change.

### How a list's items are matched

By `id`, when every item of both lists has a text or number `id` of its own and no two in a list share one. Otherwise by place.

A list was first matched by place alone. Delete the first of 200 items and each of the rest was compared with what stood in its place before, matched nothing, and came back new. A second phone's row can also land before the end, since rows added at once list by phone id, so a merge shifts a list as a matter of course.

The owner chose this on 2026-12-19: "match by id now and record change-driven reads on 470". The session had offered three ways, with their precedent:

- **By `id`,** chosen. Every row a description gives `show` has one already, so it's the module's own notion of identity carried one step further, and a caller says nothing. Redux Toolkit's entity adapter builds its ids in the same way.
- **Leave it, and have a screen key its rows.** React's `key` reuses the row's elements, but the row still runs again, since its item is a new object. #470's rule 3 has "React code never compensates".
- **Have `show` say what identifies an item.** It's explicit, as React's `key` and Solid's `<Key by>` are. But it asks the caller for something so the module can keep its promise, which is what `keeper`'s lists did.

TanStack Query's `replaceEqualDeep` matches by place, read from its source, and has the same limit.

The owner then put a fourth way: "since we both reads and writes are encapsulated, don't we know which item in a list has been removed or which one has been added and write time? can't the caching take advantage of the intent to know which items actually change so that we don't even need to compare the entire list against itself on each change." Yjs's events, Automerge's patches and Replicache's watch all work so. It isn't built, and [#470](https://github.com/DetweilerRyan/split/issues/470) records it. What stands in its way here:

- **Not every change arrives as writes.** A whole state, a join with the stored copy on each save, and a load from storage arrive as a finished state. Those still need a comparison, which has to match by `id`, so this is the part of it needed either way.
- **What's written isn't always what changes on screen.** A write can lose to one made at once, a change can wait for an earlier one, and removing a person hides their claims. The engine would have to report what took effect.
- **`show` works across rows.** Renaming Ana can change the number after Bob's name. To update what's shown from what changed, the module would need to know what each shown thing is made from, which comparing the result spares it.
- **The engine walks the whole room on each change already,** to hide what a removal hides and to list each table in order. Dropping the reader's pass leaves those.

### An object in two places

When a `show` step gives one object in two places, a fresh read has one object there. A reader rebuilt it once for each place, so it came back as two that held the same.

Now a reader gives back `show`'s own object, or list, when it kept nothing of the earlier one in it. So an object that's wholly new stays one object, and nothing is copied. One that's partly new is still rebuilt for each place. The readme asks for a tree.

The owner chose this on 2026-12-19: "go with your recommendation". The session had offered it against two others:

- **Record each object rebuilt in one comparison,** so a second place gets the first's result. It covers every case, and a value that holds itself. It costs an entry for each object on every read, for a case no caller has. `structuredClone` works so.
- **Leave it, and ask for a tree.** Immer does: "no object should appear twice in the tree". So does Mutative.

What a copy stores can't hold one object in two places, since it's been through JSON. Only a `show` step can make one.

### A date or a URL

A shared document holds what JSON can, so the receipt room stores a date and a URL as text, and its `show` step makes each anew on every change. A reader can't look inside one to compare it, so each is a new object every time.

The session offered to teach a reader these two kinds: a `Temporal` value by its `equals`, a `URL` by its `href`. The owner chose to change what's stored instead, on 2026-12-19: "i'd like for us to actually store Temporal and URL values. look into ejson and consider a yjs like provider for serialization support for sharedDocuments." Of two ways to do that, the owner chose the one the session didn't recommend: "go with option 1", the copy in memory holding the values themselves, with an EJSON-style encoder wherever a copy leaves. The other was a codec on each value in a description, with the engine still storing JSON.

It changes the engine and the stored format, so it isn't built here. [#492](https://github.com/DetweilerRyan/split/issues/492) has it, with what the session found about EJSON, Yjs and each edge. Until then these three are new on every change, as the readme says.

### Everything a reader gives is frozen

Each list and plain object in what a reader gives, at any depth, always. It was frozen by chance before: a part `show` gave was frozen if a schema's `.readonly()` had frozen it, and a part a reader rebuilt never was.

The owner chose this on 2026-12-19: "go with A". The session had offered it against two others:

- **Freeze a rebuilt part only when `show`'s was,** so a reader's result matched a fresh read in this too. It's the least change that makes the promise exact.
- **Leave it, and say it may or may not be frozen.** TanStack Query doesn't freeze.

Why all of it. Readers share what they give: a stored row shows as one object to every reader of a description. A change to it in place would show to them all, and whether it threw or went through hung on chance. Immer freezes all that `produce` gives, in production too since its version 8, and Redux Toolkit with it. The types already say readonly, and this makes the value agree.

What it costs: one pass through what a reader hasn't frozen before. It remembers what it froze, so a part given again isn't gone through again. It isn't measured.

What it reaches beyond a reader's own objects:

- **What `show` gave is frozen,** though the caller made it. Immer does the same to what a producer returns.
- **A value described with `z.unknown()` is frozen in the copy,** since zod gives the stored object itself. The engine builds a changed copy and never changes one in place. A reviewer ran it on copies frozen all through, 1,500 generated runs, and it never failed.
- **A value that isn't plain can't be frozen** to any effect: freezing a `URL` doesn't stop its setters.

## What a review found

An independent review on 2026-12-19 rebuilt the old receipt room from the diff and compared it with the new one over 5,000 generated runs of three phones, with hostile writes, every kind of sync, reloads and compaction. It found no stale read and no two copies that showed differently.

Fixed:

- **`either` skipped a write of null** and showed an earlier one, where `readCopy` shows the null. It was the one difference from the old room, in 104 of 3,920 raced states, and only for a null that no honest phone writes.
- **A value named as something every object inherits,** such as `constructor`, threw when read.
- **A write a schema reads as `undefined` was taken for no write,** so its resolver was skipped.
- **A field added to the receipt and never described compiled,** though the room's readme said it wouldn't. `details` and an item's `values` now must cover `RoomMetaFields` and `ItemFields`. Since #499 took those two types away with the edits they served, only an amount anyone can set, a `ChangeableAmount`, is checked so.

Fixed after it, at the owner's word:

- **Identity was lost on every save in `roomCopyStore`.** After each edit and each pull, the store joins its copy with the one the device stored, and the join rebuilds every row and value both hold. Every person and item came back new, though equal. [Where identity is kept](#where-identity-is-kept) says what changed.

Not fixed:

- **Typed writes check a literal's names, and no more.** `one.set(fields)` with a variable isn't checked for extra names, and the receipt room's values are `unknown`, so their types aren't checked at all. An action can also return a write built by hand, to any table.
- **A write takes what the schema gives, and stores it as it is,** so a schema that transforms wouldn't read its own write back. The receipt room has none. The readme says to avoid one.
- **The lint rule for merge tests can be passed by** a module that imports only `row` and calls its actions, a re-export of `document`, a `.ts` extension or double quotes in the import, or a `show` step added to another module's description.

## What a second review found

A second independent review, on 2026-12-19, after the rebase onto `main`. It looked hardest at what the first hadn't seen: the reader's comparison, `show` as a plain function, and the first review's fixes. It rebuilt the old receipt room again and ran 6,000 generated runs of three phones, 73,420 steps, against a fresh read, a reader for each phone, and one reader given every phone's copies in any order. Its verdict: safe to build screens on.

Fixed, each with a test that fails without it. None could be reached from the receipt room but the key order:

- **A reader gave `0` where a fresh read gives `-0`,** since two comparisons used `===`. They use `Object.is`.
- **A reader kept a list with a gap where the new one had a value.**
- **A reader kept an object's earlier key order.** In the receipt room that took two phones adding a person under one id, which honest phones don't.
- **A reader kept an object that differed only under a symbol or a hidden key,** and gave an object with a prototype for one with none. An object is compared part by part now only when its own listed keys and their values say all of it.
- **Four statements in the documents were wrong,** such as that `show` runs only when a stored part changed.

Not fixed, and for the owner:

- **A list's items were matched by place.** Delete the first item and every item after it was a new, equal object, in what `show` gives. Since fixed: [How a list's items are matched](#how-a-lists-items-are-matched).
- **What a reader gave wasn't always frozen** where `show` gave something frozen. A part was frozen when it was `show`'s own, and not when a reader rebuilt it. Since fixed: [Everything a reader gives is frozen](#everything-a-reader-gives-is-frozen).
- **A value that isn't plain, which a `show` step makes, is new on every change.** In the receipt room that's `purchasedAt` and `rateDate`, which hold `Temporal` dates, and `website`, which holds a `URL`, each once it's set. Not fixed here: [A date or a URL](#a-date-or-a-url).
- **Only the amounts a person can set are checked as described,** which since #499 are the bank charge and the two tips. Leaving any other detail out of the description compiles, and it then shows its fallback.
- **A value that refers to itself** overflows the stack in the comparison. Nothing read from JSON can.

## What a third review found

A third independent review, the same day, of the fixes above and the whole change again. Its verdict: safe to build screens on, and the fixes sound. It ran the old receipt room against the new once more, with key order compared: 5,500 runs, 106,358 reads of one reader given every phone's copies forwards and backwards, and no difference. A generated test of the reader's promise, over 35,000 runs, found the kinds of value below and no other.

Fixed, each with a test that fails without it. None can be reached from the receipt room:

- **A list that carries more than its items was compared item by item,** so a reader gave an earlier pattern match's `input`, dropped an extra key, and gave a plain list for a class's. A list with no prototype threw. A list is compared item by item now only when it's a plain one.
- **A getter came back as a plain value.** An object with a getter is compared by identity now.
- **Two tests of the last fixes didn't guard what they named:** a gap against `undefined`, and `-0` in an object with no list beside it. Each has a test of its own now.
- **Two statements in the readme were wrong:** that a reader never gives anything frozen, and that `record` is for syncing.

Not fixed, and for the owner:

- **One object under two keys came back as two objects** after a change, where a fresh read gives one. Since narrowed: [An object in two places](#an-object-in-two-places).

## What a fourth review found

An independent review of `8333e985`, which the owner asked for on 2026-12-19, of matching by id, giving back `show`'s own object, and freezing. It judged the receipt room safe to build screens on: nothing it found can be reached from there. It ran 43,000 generated runs on a `show` reader, 9,000 through the engine, 4,500 on the receipt room, and 20 planted bugs.

Fixed:

- **A link's value wasn't frozen,** and a change to one changed the copy, since a link is read when it's asked for and was in nothing a reader froze.
- **Two planted bugs lived.** No test had an id missing or shared in the new list only, or a part frozen on top and not inside.
- **A test asserted nothing** once everything was frozen: the one of `show`'s own object being given back. It checks identity now.
- **`hasIds` checked for an empty list,** which changed nothing.
- **The readme didn't say** that freezing reaches a fallback, a constant, what a schema's `.catch()` gives and what `loadCopy` was given, nor that a list is matched by id all or nothing.

Not fixed:

- **A value that holds itself runs out of stack on a second read.** Freezing ends on one; comparing doesn't. The readme now forbids one. Recording each pair compared would fix it.
- **An item under a new id loses its unchanged parts,** where matching by place kept them. Falling back to the item in its place would keep them. Not run.
- **An object on a link is new after a merge or a load,** where the same value among the document's values is kept. A link's values aren't compared with the last read's.
- **The engine costs more than a reader.** On the largest test room, on a loaded machine, a reader took 6 to 7 ms for a change, an edit 15 to 18 ms, and the join with the stored copy on each save about 93 ms. The join predates this module.
