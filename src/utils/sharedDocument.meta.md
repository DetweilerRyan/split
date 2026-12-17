# Shared document: reasons

The reasons for [the shared document](sharedDocument.readme.md), as [#448](https://github.com/DetweilerRyan/split/pull/448) left it on 2026-12-17. The sources behind its rules are in [merge design's sidecar](../../docs/engineering/merge-design.meta.md).

## Asked for

The owner asked in a Claude Code session on 2026-12-17: "Can you make sure that what has been built can be continued to be improved on by modals less capable than you are (Fable 5.2). lean towards deep modules and intuitve strateforward merge testing practices that doesn't just rely on documentation, prose and review (possibly intorucing a new category of test files *.merge.property.tsx if it would be helpful). maybe consider introducing reusable, composable and context free crdts that allow for business logic to be sprinkled on top so that the hardest problems are solved. but don't go too far down the generalized crdt path."

It replaced `roomChanges.ts`, which held one merge rule for each field of a room in 781 lines. Adding a field there meant a new kind of change, a new merge rule and new tests of each race.

Earlier in that session the owner set how copies sync: "i'd like to also encorporate yjs-style diff. Also, you're talking like our server is authoritative but i'd like our appraoch to be decentralized such that we can support as much a local first project as possible. also, in the future i want clients to be able to propegate updates peer to peer so as to minimize server load".

## Decisions

- **Five pieces, and no more.** They're what a receipt needs. Not taken, so as not to go "too far down the generalized crdt path": counters, text, nested documents, moving a row, and a merge rule chosen for each field.
- **A document isn't declared.** Writes name their table and value, and the module on top checks what it reads. An older app then keeps and passes on a value it doesn't know, so adding one needs no new format.
- **Every part merges on its own,** by the latest write, the earliest add or a flag that never clears. The whole merge is then commutative, associative and idempotent, so a copy can merge with any other, in any pattern.
- **A change is merged as a state holding only that change,** so applying changes and merging whole states are one function.
- **A change's writes happen together.** A copy that can't read one write takes none, so it never shows half an edit.
- **Changes carry their phone's sequence number, and each copy a version.** One counter for each phone gives both dedupe and the diff. Its size grows with loads that write, not with changes.
- **A change waits for its phone's earlier ones,** so a version always means a phone's first changes.
- **A change this app can't read isn't claimed.** `roomChanges.ts` held it, and said its version had it. Not claiming it is simpler, and loses nothing: an updated app asks for it again. The phone that made it can't reach others through an older server until that updates, so the server deploys first.
- **A copy that dropped its log sends its whole state.** After merging one, a copy keeps the rest of its own log, so it can still send its own unsent changes one by one.
- **A removal drops what it hides,** as part of every merge. Removals never clear, so dropping early or late ends the same.
- **The earliest add of an id keeps its place.** Each row is then after one stamped earlier, so honest rows can't form a ring. Keeping the latest let a repeated add hide every row.
- **A row placed after a later-stamped one goes first.** No honest phone makes one. A hostile one could otherwise hide every row in a ring.
- **A new phone id each load, not a save before each send.** A change sent but never saved comes back from the copy that got it.
- **Different writes that share a stamp pick the larger as JSON with sorted keys,** so storage that reorders keys changes nothing.
- **Row keys carry a prefix,** since a row's id may be `__proto__`, which zod drops from a record.

## Options not taken

- **Yjs stored in Convex,** whose rows are opaque bytes: no query across rooms, and no rules of our own.
- **A server that orders changes,** the spike's first design. The owner's direction to decentralise replaced it.
- **A hybrid logical clock,** which adds wall time to each stamp. It bounds a far-future stamp only where each phone refuses one too far from its own clock. Phones whose clocks differ would then refuse different changes, and their copies would differ.
- **Detecting a reused phone id.** [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows that version vectors can't, and names changes by their hash instead.

## Measurements

Taken on [#448](https://github.com/DetweilerRyan/split/pull/448) on 2026-12-17.

- **`npm run test:mutation:merge`:** 442 of 459 planted bugs caught, 96.3%, in about 5 minutes. Read one by one, the 17 left don't change what the module does. It fails under 95%.
  - **It found gaps its author had missed.** No test made several writes in one change, no two phones added one id, and every run started from a full document.
- **A room where 20 people each claim all of 200 items** takes 993 KiB, one of 8 people and 30 items 71 KiB. With 50 people and 200 items it takes 2.3 MiB, over Convex's limit of 1 MiB for one document.
- **In the largest of those,** recording an edit took 20 ms, and merging a whole state 64 ms, on the sandbox.
