# Room changes: reasons

The reasons for [the room changes module](roomChanges.readme.md). Each description of its code below is as [#448](https://github.com/DetweilerRyan/split/pull/448) left it on 2026-12-17. The rules it follows, and their sources, are in [merge design's sidecar](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.meta.md).

## Asked for

- **The spike,** the owner's request in a Claude Code session on 2026-12-16: "start a spike". It followed the owner's reasons for leaving Liveblocks: "more control over the database", "the option to implement custom crdts and the query across documents", and Convex's "better support for preview deploys in vercel".
- **Copies that merge as equals,** the owner's direction in the same session: "i'd like to also encorporate yjs-style diff. Also, you're talking like our server is authoritative but i'd like our appraoch to be decentralized such that we can support as much a local first project as possible. also, in the future i want clients to be able to propegate updates peer to peer so as to minimize server load".
- **A stored colour, and Yjs's order,** the owner's choice in the same session. Not chosen: ordering by join stamp with colour from place, which recolours people after a late join; and Yjs's order with colour from place, which recolours people after two concurrent joins.
- **Colour ties broken by the person's id,** the owner's decision in the same session: "yes, break colour ties by person id". It answered whether people who join at once on phones listing the same people always share a colour: with ties broken by the lowest colour, they did. With 3 people listed, two such joiners now clash about one time in four. The cost: colours no longer follow a fixed sequence, so the first person isn't always the first colour.
- **These documents,** the owner's request in the same session: "add readme and meta sidecars to the roomchanges module". The module's long header comment moved into them.
- **The fixes of 2026-12-17,** the owner's requests in the same session: "i wan't you to very thoroughly review 448 and 456", then "yes, make the fixes on both pull requests". [What the review found](#what-the-review-found) lists them.

## Decisions

- **Every field merges on its own,** so `mergeRooms` is a join: commutative, associative and idempotent. A copy can then merge with any other, in any pattern, which syncing phone to phone needs.
- **Changes carry their phone's sequence number, and each copy a version.** One counter per phone gives both dedupe and the diff. Its size grows with phones, not changes. Not taken: a list of every change id applied, which the server-ordered design kept and which grew forever.
- **A change is merged as a room holding only that change,** so applying changes and merging whole rooms are one function. Receiving 20,000 changes is then one merge.
- **A change waits for its phone's earlier ones,** so a version always means a phone's first changes. A diff found from versions then never skips a change.
- **A copy that dropped its log sends its whole room.** The merge is a join, so a whole room merges the same as the changes it holds. After merging one, a copy keeps the rest of its own log, so it can still send its own unsent changes one by one.
- **A removal drops the claims and the name it hides,** as part of every merge. Removals never clear, so dropping early or late ends the same, and the merge is still a join. This replaced keeping them hidden, on the mistaken reason that dropping them broke the join.
- **A change this app can't read is held as it came, not skipped.** Its version says the copy has it, so nothing sends it again. Skipping it, the first design, lost it for good once the app updated.
- **A known kind with an unknown field is unread too,** rather than half applied, so every reader is strict.
- **A whole room of a newer format is refused whole.** Merging it would drop fields while claiming the version that held them.
- **The earliest add of an id keeps its place.** Each row is then after one stamped earlier, so honest rows can't form a ring. Keeping the latest, the first design, let a repeated join hide everyone.
- **A row placed after a later-stamped one goes first.** No honest phone makes one; a hostile one could otherwise still hide every row in a ring.
- **A new phone id each load, not a save before each send.** Both were proposed in the review. The new id alone is enough: a change sent but never saved comes back from the copy that got it. Its cost is one version entry for each load that writes.
- **Different values that share a stamp pick the larger as JSON with sorted keys,** so storage that reorders keys changes nothing. It keeps whole-room merges a join, and no more: copies synced by changes still differ when a phone id is reused.
- **Item keys carry a prefix,** since an item may be called `__proto__`, and zod drops a record's key of that name.
- **Rooms list in time near their size.** The list order groups rows once and walks them with a stack. Its first version refiltered every row at each step, and listing 1,000 people, each joined after the last, took over 7.5 s.

## Options not taken

- **A server that orders changes,** the spike's first design, on 2026-12-16. A join made offline then never moved anyone the server listed. The owner's direction to decentralise replaced it.
- **Yjs stored in Convex,** whose rows are opaque bytes: no query across rooms, and no rules of our own.
- **A hybrid logical clock,** which adds wall time to each stamp, so the latest write is nearer the last by the clock. It bounds a far-future stamp only where each phone refuses one too far from its own clock. Phones whose clocks differ would then refuse different changes, and their copies would differ. Holding such a change until the clock catches up would avoid that.
- **Detecting a reused phone id.** [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows that version vectors can't, and names changes by their hash instead. It's worth it only with authenticated phones.

## What the review found

On 2026-12-17, two reviews, one of which saw only the code, ran counterexamples against the module as of 2026-12-16. Each item now has a test.

- **A phone that reloaded after a failed save** reused sequence numbers, and its copy and the server's differed for good.
- **A change an older app skipped** was never applied after it updated, and an older server copy spread the loss.
- **A repeated join or item** hid rows, up to the whole list.
- **A known kind with a new shape** threw, and lost every change after it in the message.
- **An ill-formed intent** was recorded, with nothing shown and nothing reported.
- **A tick of 2^53** made every later stamp equal, so a claim couldn't be undone.
- **A whole room** was merged unchecked.
- **Item ids such as `constructor`** threw.
- **Receiving 8,000 changes** took about 7 s.

## Measurements

Taken on #448 on 2026-12-16.

- **Bugs planted by hand:** 27 in the module and 1 in the tests, run on 2026-12-17 against 5 runs of the properties and 1 of the examples. All were caught, one only after an example was added for it. #448's description lists them. The table of 2026-12-16 covered about half the contracts, though this sidecar then said all.
- **Putting a join after the first person, not the last,** had survived on 2026-12-16 and was judged harmless. It isn't: where two people each joined first, it lists a new person between them. The properties now start from an empty room too, and catch it.
- **Each race and fault** shows in 14% to 67% of 1,000 generated runs; a reload that loses saves in 47%.
- **A Convex trial** of the first design, against a self-hosted backend: 10.9 ms median from a write to a subscribed client, and about 131 writes a second to one room from three clients.
