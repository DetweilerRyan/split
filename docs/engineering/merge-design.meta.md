# Merge design: reasons and sources

Why [merge-design.md](merge-design.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## Asked for

The owner asked in a Claude Code session on 2026-12-16: "make sure that there is documentation on how to implement production grade crdts and that you have tests that prove each of the contracts/rules that make a crdt production grade beyond just the corectness of the eventually consistant state. also, consider that the production grade crdt advice is all regarding generalpurpose crdts but since we are writing bespoke crdts with embedded business logic and captured user intent we can possibly overcome some of the shortcomeings of crdts in unique ways."

Earlier in that session the owner set the direction: "i'd like our appraoch to be decentralized such that we can support as much a local first project as possible. also, in the future i want clients to be able to propegate updates peer to peer so as to minimize server load", and asked to "encorporate yjs-style diff". Asked how colours and places should behave once no server orders joins, the owner chose a stored colour and Yjs's order.

## Where a bespoke merge beats a general-purpose one

The reasons for [Use what you know of the business](merge-design.md#use-what-you-know-of-the-business). General-purpose CRDTs such as Yjs merge any shape the same way, so they can't know what a change meant. The problems their users report, and how that section's rules avoid each:

- **History that can't be cut.** Yjs keeps every insert's position, and "There can always be offline clients, so you can't safely wipe the history" ([forum](https://discuss.yjs.dev/t/clear-document-history-and-reject-old-updates/945)). A field whose rule is the latest write keeps one value, so state grows with rows. Compaction drops only the log, and a whole-state merge stands in for it.
- **Maps that grow with every write.** A Yjs map written about once a second grew about 30 MB a day ([forum](https://discuss.yjs.dev/t/document-growing-unbounded/3729)). The same field here is one stamped value.
- **No validation.** "YJS doesn't currently have anything like middleware" ([forum](https://discuss.yjs.dev/t/validation-security-and-middleware/2229)). A change that names its intent can be checked from its own fields, the same way on every copy.
- **No migrations.** One user called migrations "the biggest glaring flaw with Yjs" ([forum](https://discuss.yjs.dev/t/what-is-the-correct-way-to-apply-document-migrations/2321)). A change of a known kind can be translated, and one of an unknown kind is skipped.
- **Repair after the merge.** The room's Yjs document repairs the merged state when it's read ([Sync](sync.md)). A rule chosen per field makes the repair the merge itself: a removal hides its claims, rather than a reader deleting them.
- **Conflicts that need not exist.** A claim kept per item and person never conflicts with another person's claim. A shared list of claimants would.
- **What the person saw.** A general-purpose list can't know which colours a phone showed. A join that stores the colour it picked keeps it, as the owner chose.

The owner asked in the same session why this section lived only in the sidecar:

> why is "Where a bespoke merge beats a general-purpose one" only documented in the meta sidecar and not in the readme?

Its techniques were instructions, which belong in the document, so they moved there. The evidence stayed here.

## The contracts, and the tests that prove them

Each contract has a test on the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448), in `src/domain/room/roomChanges.property.test.ts` and `roomChanges.test.ts`. A bug planted for each, by hand, was caught; #448's description lists them.

## Sources

Checked on 2026-12-16.

- **Shapiro, Preguiça, Baquero and Zawirski,** ["Conflict-free Replicated Data Types"](https://inria.hal.science/inria-00609399), SSS 2011: a state merged by a join, a least upper bound, converges in any order and grouping, and when repeated. The source of "Merge as a join".
- **Almeida, Shoker and Baquero,** ["Delta State Replicated Data Types"](https://arxiv.org/abs/1603.01529), 2018: sending only the part of the state another replica lacks keeps a join's guarantees. The source of syncing by difference, with a whole-state merge in reserve.
- **Roh, Jeon, Kim and Lee,** ["Replicated abstract data types"](https://doi.org/10.1016/j.jpdc.2010.12.006), JPDC 2011: RGA lists an insert after the element its replica saw, which keeps two listed elements' order. The source of the list order and "Keep the view still".
- **Kevin Jahns,** ["Are CRDTs suitable for shared editing?"](https://blog.kevinjahns.de/are-crdts-suitable-for-shared-editing/) and Yjs's [INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md): metadata kept per run of edits, deletions kept as ranges, and deleted content dropped. The source of "Grow with the rows, not the edits".
- **Yjs's documentation:** [document updates](https://docs.yjs.dev/api/document-updates) are commutative, associative and idempotent, and sync by state vector. Its [FAQ](https://docs.yjs.dev/api/faq) warns a reused client id can corrupt a document "permanently". The sources of "Sync by difference" and "Never reuse a writer id".
- **y-indexeddb** [source](https://raw.githubusercontent.com/yjs/y-indexeddb/master/src/y-indexeddb.js): merges stored updates into one once 500 accumulate. The source of "Compact safely".
- **Hocuspocus's** [hooks](https://tiptap.dev/docs/hocuspocus/server/hooks.md) and **JupyterLab's** [issue #243](https://github.com/jupyterlab/jupyter-collaboration/issues/243): production users add authentication and persistence around Yjs. Replacing a document's whole content grew it by the file's size each time.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: proofs failed on network assumptions. The source of "Survive the network".
- **Kleppmann, Wiggins, van Hardenberg and McGranaghan,** ["Local-first software"](https://www.inkandswitch.com/local-first/), Onward! 2019: data that works offline and syncs with any peer. The source of the owner's direction.

## Measured on the spike

- **A listing that redid its search at every level** took over 7.5 seconds for a room of 1,000 people, each joined after the last. The test for "Stay fast as it grows" caught it; grouping rows once fixed it.
