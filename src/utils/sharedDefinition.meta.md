# Shared definition: reasons

The reasons for [the shared definition](sharedDefinition.readme.md). [#470](https://github.com/DetweilerRyan/split/issues/470) lists the rules this module answers, by number.

## Why a description

- **A caller describes a document once, composed as zod schemas are, and gets typed reads.** The shared document takes no domain types and lets an invalid value be stored. So each selector over it parsed and checked what it read on every read, and gave new objects whenever the document changed, whatever had changed.
- **TypeScript infers every type from a description.** No caller writes a type. `sharedDefinition.test.ts` checks it: branded ids survive, a link or an action takes only ids of its own tables, and a misspelt name fails the type check in a read or a write.
- **It's a separate module, not a change to `readCopy`.** `readCopy` and `record` stay: a definition's actions call `record`, and the merge tests use both. No other module outside tests called either on 2026-12-19.
- **A description is opaque:** a value's is one function, `shown`. A value's type then appears in one place, so a table of descriptions of different types needs no cast, and nothing outside can skip the check.
- **Two lines disable a lint rule in `mapped`.** TypeScript can't build a mapped type key by key, so one function states the result's type. The type tests check what callers get.

### Which of #470's rules it answers

- **Rule 1, check once.** A stored value is checked and resolved the first time it's read. A test counts the checks.
- **Rule 2, never show a value that fails its checks, and keep it.** A test reads a stored value that fails, and finds it still stored.
- **Rule 3, the same object for what didn't change.** Tests cover a row, a table's list, the tables, the values, the parts of a value and the whole document. In the receipt room they cover a person and an item, at the store, across a save.
- **Rules 7, 8 and 11.** A value's description names how it resolves. A resolver gets values only, so it can't change what copies hold.
- **Rules 9 and 10.** A part's actions are the only way to write, and copies send the writes.
- **Gap: rule 5,** that one change touches one thing. A person joining still changes every item, since each item lists everyone's claim.

## How a value resolves

- **`resolve` has no default,** so each value's description says how it resolves. That's a preference over defaulting to a ready-made one.
- **The ready-made resolver is `either`, not "latest".** With [no tick](sharedDocument.meta.md#no-clock-that-phones-share), nothing says which of two writes made at once is later. A name that claimed it would mislead.
- **Any caller may write its own resolver.** A resolver never changes what's stored, so the worst a bad one does is show differently on two phones, which a merge test catches.
  - **Option not taken: only a ready-made list.** Each new rule the receipt needed would mean a change to a shared utility.
  - **Option not taken: a custom one only through a marked door that requires a merge test.** Lint already requires a merge test beside anything that writes to a shared document.
- **A resolver gets its writes in every copy's order.** A stored value's writes aren't always held in that order, and a resolver that reads position, as `either` does, would otherwise show differently on two copies. `writtenIn` sorts them.
- **A resolver gets only writes that pass the schema.** It then has one type to handle, and a broken phone's write can't win.
- **`either` shows a write of null.** Skipping it showed an earlier write, where `readCopy` shows the null. On 2026-12-19 that differed in 104 of 3,920 raced states, and only for a null that no honest phone writes.
- **A write a schema reads as `undefined` still counts as a write.** Taken for no write, its resolver was skipped.

### Room for the newest write to win

Nothing is built for this. A use may come that needs the newest write to show, and this module should support both. Two things here leave room for it, and a change should keep both:

- **A resolver is given its writes in an order, and takes no stamp.** A value that asked for ticks would get its writes ordered by tick, then phone. "Latest" is then the last one, with no change to what a resolver is.
- **The choice is each value's.** A description names how a value resolves, so one value can use ticks while the rest don't.
- **What ticks would need:** a counter stored with each write, so a new stored format, and an answer to a phone that claims a huge one, which wins every conflict after. [The shared document's sidecar](sharedDocument.meta.md#no-clock-that-phones-share) says why it has none.

## Actions

- **Each part of a description defines the actions that reach it,** as plain functions that give typed writes. Nothing else writes, and copies send the writes.
  - **Option not taken: typed writes alone, with the receipt room's `switch` the only list of edits.** A change could still skip the action.
  - **Option not taken: sending the action, to run again on every copy.** That needs a server in charge.
- **An action's check is a courtesy,** #470's rule 10. It wasn't chosen on its own. It follows from copies merging as equals: a rule each phone checked can break when their changes merge, as research on local-first invariants finds.
- **A part's actions are a function of the row or document they act on,** `actions: (one) => ({ … })`. TypeScript infers that form in full.
  - **Option not taken: a table of functions that each take it first.** TypeScript couldn't type the first parameter, and every action needed an annotation.
- **A call names the copy and phone first, then the action:** `rows.people(copy, phone, id).rename(name)`. The actions are then made for one row, with no lookup by name at run time, which [least power](../../docs/engineering/code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job) ranks last, for when nothing weaker works.
- **A row's action gives one write, and to its own row only.** Anything wider is the document's.
- **Adding a row is a document's action.** Adding a person needs every person's colour, which only the document sees.
  - **Option not taken: the table defining `add`.** A table has no description of its own to hold an action.
- **The receipt room keeps `RoomEdit` and a `switch` over it,** which names the action for each kind of edit. The merge tests make edits as data, and the union is what makes the type check fail for a kind of edit with no test. The `switch` holds no logic.
- **The receipt room describes its details and an item's fields as `z.unknown()`,** and checks them in `show`. Their schemas need the room's currency, and are shared with the Yjs room in `roomSnapshot.ts`. Their names are still typed, so a misspelt write fails.
  - **Reopen when:** the Yjs room goes. Those schemas can then be split by field.
- **Only the amounts a person can set are checked against the description:** the bank charge and the two tips, each a `ChangeableAmount`. The types that listed every detail, and every field of an item, went with the edits they served, in `main`'s #499.
  - **Gap:** leaving any other detail out of the description compiles, and it then shows its fallback.
- **Gap: typed writes check a literal's names, and no more.** `one.set(fields)` with a variable isn't checked for extra names, and the receipt room's values are `unknown`, so their types aren't checked at all. An action can also return a write built by hand, to any table.
- **Gap: a write takes what the schema gives, and stores it as it is,** so a schema that transforms wouldn't read its own write back. The receipt room has none, and the readme says to avoid one.
- **Gap: the lint rule for merge tests can be passed by** a module that imports only `row` and calls its actions, a re-export of `document`, a `.ts` extension or double quotes in the import, or a `show` step added to another module's description.

## What's worked out from more than one value

- **A value with one right way to be seen goes inside a description, in `show`,** such as "Bob 2" or an amount in the room's currency. One screen's question, such as what Ana owes, stays outside.
  - **Option not taken: all of them inside.** A receipt's rules change with the receipt, and a screen's question with the screen. Nothing needed general machinery for screens' questions.
  - **Option not taken: all of them beside the description.** "Bob 2" and the currency rule would then be written again in every reader, and a description would hand back an amount nothing had checked.
- **`show` is a plain function that keeps nothing itself.** A reader compares its result with the one before, [below](#where-identity-is-kept).
  - **Option not taken: helpers that remembered what was made of each row,** `keeper` and `listKeeper`, told everything a row's result was made from. Leave one thing out and a stale value showed. That handed the module's bookkeeping to its caller.
  - **Option not taken yet: a proxy that tracks what's read.** A proxy sees reads of what it wraps, and not what a closure captured. The number in "Bob 2" is worked out from everyone's names, outside what builds Bob, and closed over. A proxy wouldn't see it read, so Bob would go stale: the same fault, with no list to look at. Comparing the result has nothing to declare and nothing to track, so nothing can be left out. React's answer to captured values was a compiler, since only the source shows them. MobX and Vue, which are built on proxies, each document this as a pitfall, and Vue lints for it.
    - **Least power doesn't rule one out.** It ranks constructs and forbids none: a proxy is warranted where it makes a deep module deeper with no leak.
    - **One can still be added beneath this,** as a way to skip building a row whose reads it can all see, with the comparison as the net. Nothing a caller writes would change.
  - **Cost:** on a room of 200 items that 20 people all claim, building everything took about 4.2 ms a change, against 2.5 ms with the helpers, on a loaded machine on 2026-12-19. That's before the comparison, which isn't measured.
  - **Cost:** a price is checked again on each change, where #470's rule 1 says once. The receipt room did the same before it was built on this.

## Readers

- **A reader for each room, and what a stored row shows shared by all.** A reader remembers one room's last result. Kept on the description, two open rooms would each wipe the other's. What a stored row shows depends only on the row, so sharing it is safe.
- **It rests on the shared document keeping stored objects.** `record`, and `receive` of single changes, keep a row or a value's writes as the same object until one changes. Tests in `sharedDocument.test.ts` pin that for rows. Where it doesn't hold, such as after a join with a stored copy, a reader compares instead.
- **Links aren't kept between copies.** A link is looked up when asked for, so `links` closes over its copy. Keeping it would need the document to say which links changed.
  - **Gap:** an object on a link is new after a merge or a load, where the same value among the document's values is kept.
- **A value named as something every object inherits, such as `constructor`, reads as any other.** One threw when read.

## Where identity is kept

- **A reader keeps what shows the same, by comparing.** When a stored row is new, it compares what the row shows with what it gave for that row before, and gives the earlier object again when they hold the same. A value is compared the same way, part by part, and so is what `show` gives.
  - **Why:** the store joins its copy with the one the device stored after each edit and each pull, and the join rebuilds every row and value both hold. On 2026-12-19 every person and item came back new on every save, though equal.
  - **Why here:** it covers every way a copy is made, touches no merge code, and makes "shows the same, so is the same object" true whatever the engine does.
  - **Option not taken: the engine's merge keeping an entry a join didn't change.** It fixes the cause, but adds a comparison of every write both copies hold to each merge, in the code that once lost unsent edits, as [#461](https://github.com/DetweilerRyan/split/pull/461)'s fourth review found.
  - **Option not taken: the store skipping the join when the stored copy adds nothing.** It covers a save, and not a whole state from the server or another tab.
  - **Option not taken: leaving it to callers to project and memoise.** They do, for what they build: one screen's question is that screen's to keep stable, with a shallow comparison. But a shallow comparison can't see through a list of new, equal objects, so what's beneath a caller has to be stable first. Redux's and Zustand's guidance on selectors assumes that, and TanStack Query's `replaceEqualDeep` does this same comparison when data arrives, so its callers needn't.
  - **Option not taken: Immer.** It keeps what a draft's writes didn't touch, by watching the writes. Here nothing is written: two trees arrive that were built apart and hold the same, which Immer doesn't compare.
  - **Cost:** a comparison of each row whose stored object is new, once. After a save that's every row. It isn't measured.

### How a list's items are matched

- **By `id`, when every item of both lists has a text or number `id` of its own and no two in a list share one.** Otherwise by place. Every row a description gives `show` has an id already, so it's the module's own notion of identity carried one step further, and a caller says nothing. Redux Toolkit's entity adapter builds its ids in the same way.
  - **Option not taken: by place alone,** as TanStack Query's `replaceEqualDeep` does, read from its source. Delete the first of 200 items and each of the rest was compared with what stood in its place before, matched nothing, and came back new. A second phone's row can also land before the end, since rows added at once list by phone id, so a merge shifts a list as a matter of course.
  - **Option not taken: a screen keying its rows.** React's `key` reuses the row's elements, but the row still runs again, since its item is a new object. #470's rule 3 has "React code never compensates".
  - **Option not taken: `show` saying what identifies an item.** It's explicit, as React's `key` and Solid's `<Key by>` are. But it asks the caller for something so the module can keep its promise, which is what `keeper`'s lists did.
  - **Gap:** an item under a new id loses its unchanged parts, where matching by place kept them. Falling back to the item in its place would keep them. Not run.
- **Option not taken yet: reads driven by what a change wrote,** with no comparison of a whole list. Yjs's events, Automerge's patches and Replicache's watch all work so, and [#470](https://github.com/DetweilerRyan/split/issues/470) records it. What stands in its way here:
  - **Not every change arrives as writes.** A whole state, a join with the stored copy on each save, and a load from storage arrive as a finished state. Those still need a comparison, which has to match by `id`, so matching is the part of it needed either way.
  - **What's written isn't always what changes on screen.** A write can lose to one made at once, a change can wait for an earlier one, and removing a person hides their claims. The engine would have to report what took effect.
  - **`show` works across rows.** Renaming Ana can change the number after Bob's name. To update what's shown from what changed, the module would need to know what each shown thing is made from, which comparing the result spares it.
  - **The engine walks the whole room on each change already,** to hide what a removal hides and to list each table in order. Dropping the reader's pass leaves those.

### An object in two places

- **A reader gives back `show`'s own object, or list, when it kept nothing of the earlier one in it.** A fresh read has one object where a `show` step gave one in two places. Rebuilt once for each place, it came back as two that held the same. Now one that's wholly new stays one object, and nothing is copied.
  - **Cost:** one that's partly new is still rebuilt for each place. The readme asks for a tree.
  - **Option not taken: recording each object rebuilt in one comparison,** so a second place gets the first's result, as `structuredClone` does. It covers every case, and a value that holds itself. It costs an entry for each object on every read, for a case no caller has.
  - **Option not taken: asking for a tree, and no more.** Immer does: "no object should appear twice in the tree". So does Mutative.
- **Only a `show` step can make one.** What a copy stores has been through JSON, so it can't hold one object in two places.

### What the comparison takes care over

Each of these was a case where a reader gave something a fresh read doesn't, found by the reviews [below](#how-it-was-checked) on 2026-12-19. Each has a test that fails without it. None could be reached from the receipt room but the key order.

- **`Object.is`, not `===`.** A reader gave `0` where a fresh read gives `-0`.
- **A list with a gap isn't kept where the new one has a value.**
- **An object keeps the new one's key order.** In the receipt room the earlier order took two phones adding a person under one id, which honest phones don't.
- **An object is compared part by part only when its own listed keys and their values say all of it.** One that differed only under a symbol or a hidden key was kept, and an object with a prototype came back for one with none.
- **A list is compared item by item only when it's a plain one.** A reader gave an earlier pattern match's `input`, dropped an extra key, and gave a plain list for a class's. A list with no prototype threw.
- **An object with a getter is compared by identity.** A getter came back as a plain value.
- **Gap:** a value that holds itself runs out of stack on a second read. Freezing ends on one; comparing doesn't. The readme forbids one, and nothing read from JSON can. Recording each pair compared would fix it.

### A date or a URL

- **Gap: a date or a URL is a new object on every change.** A shared document holds what JSON can, so the receipt room stores each as text, and its `show` step makes each anew. A reader can't look inside one to compare it. In the receipt room that's `purchasedAt`, `rateDate` and `website`, each once it's set.
- **The remedy is for the copy to hold the values themselves,** with an EJSON-style encoder wherever a copy leaves. It changes the engine and the stored format, so it isn't built here: [#492](https://github.com/DetweilerRyan/split/issues/492) has it. That's a preference for a document holding a value as what it is.
  - **Option not taken: a reader that knows these two kinds,** comparing a `Temporal` value by its `equals` and a `URL` by its `href`.
  - **Option not taken: a codec on each value in a description,** with the engine still storing JSON.

### Everything a reader gives is frozen

- **Each list and plain object in what a reader gives is frozen, at any depth, always.** Readers share what they give: a stored row shows as one object to every reader of a description. A change to it in place would show to them all. Immer freezes all that `produce` gives, in production too since its version 8, and Redux Toolkit with it. The types already say readonly, and this makes the value agree.
  - **Option not taken: freezing a rebuilt part only when `show`'s was,** so a reader's result matched a fresh read in this too. It's the least change that makes the promise exact. But whether a change in place threw or went through then hung on chance: a part was frozen if a schema's `.readonly()` had frozen it.
  - **Option not taken: saying it may or may not be frozen.** TanStack Query doesn't freeze.
  - **Cost:** one pass through what a reader hasn't frozen before. It remembers what it froze, so a part given again isn't gone through again. It isn't measured.
- **What `show` gave is frozen,** though the caller made it. Immer does the same to what a producer returns.
- **A link's value is frozen too.** A link is read when it's asked for, so it's in nothing a reader gives, and a change to one changed the copy.
- **A value described with `z.unknown()` is frozen in the copy,** since zod gives the stored object itself. The engine builds a changed copy and never changes one in place. On 2026-12-19 a reviewer ran it on copies frozen all through, 1,500 generated runs, and it never failed.
- **A value that isn't plain can't be frozen** to any effect: freezing a `URL` doesn't stop its setters.

## How it was checked

Four independent reviews on 2026-12-19. The last three each judged the receipt room safe to build screens on.

- **Against the room it replaces.** Each of the first three rebuilt the earlier receipt room from the diff and compared it with this one, over generated runs of three phones:
  - 5,000 runs with hostile writes, every kind of sync, reloads and compaction, with no stale read and no two copies that showed differently;
  - 6,000 runs, 73,420 steps, against a fresh read, a reader for each phone, and one reader given every phone's copies in any order;
  - 5,500 runs, 106,358 reads of one reader given every phone's copies forwards and backwards, with key order compared, and no difference.
- **The reader's promise alone:** a generated test over 35,000 runs found two kinds of value a reader got wrong, and no other: a list that carries more than its items, and an object with a getter. Both are [above](#what-the-comparison-takes-care-over).
- **Matching by id, `show`'s own object and freezing:** 43,000 generated runs on a `show` reader, 9,000 through the engine, 4,500 on the receipt room, and 20 planted bugs. Two lived, and each has a test now: an id missing or shared in the new list only, and a part frozen on top and not inside.
- **The engine costs more than a reader.** On the largest test room, on a loaded machine, a reader took 6 to 7 ms for a change, an edit 15 to 18 ms, and the join with the stored copy on each save about 93 ms. The join predates this module.
