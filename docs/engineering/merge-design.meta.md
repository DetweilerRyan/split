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
- **No migrations.** One user called migrations, "imo, the biggest glaring flaw with Yjs, and pretty much every local-first solution" ([forum](https://discuss.yjs.dev/t/what-is-the-correct-way-to-apply-document-migrations/2321)). A change of a known kind can be translated, and one of an unknown kind is held until it can be.
- **Repair after the merge.** The room's Yjs document repairs the merged state when it's read ([Sync](sync.md)). A rule chosen per field makes the repair the merge itself: a removal hides its claims, rather than a reader deleting them.
- **Conflicts that need not exist.** A claim kept per item and person never conflicts with another person's claim. A shared list of claimants would.
- **What the person saw.** A general-purpose list can't know which colours a phone showed. A join that stores the colour it picked keeps it, as the owner chose.

The owner asked in the same session why this section lived only in the sidecar:

> why is "Where a bespoke merge beats a general-purpose one" only documented in the meta sidecar and not in the readme?

Its techniques were instructions, which belong in the document, so they moved there. The evidence stayed here.

## What others say of writing one's own

The owner asked in the session on 2026-12-16: "can you find anything on the advantages of writing custom bespoke crdts". Read that day:

- **For it:**
  - [Weidner](https://www.cs.cmu.edu/~csd-phd-blog/2023/collaborative-data-design) builds an app's own CRDT from proven pieces, so it stays correct. The source of "Build from proven pieces".
  - [Collabs](https://arxiv.org/abs/2212.02618), also Weidner's, says a programmer should choose what happens when one person deletes a row another is editing.
  - [Otter](https://techblog.atoms.co/p/protocol-buffer-crdts-outperforming) reports 90% less latency and 4 times less memory overhead than with Ditto. They're its own figures.
- **Against it:** [Ably](https://ably.com/blog/you-dont-need-crdts-for-collaborative-experiences), which sells another approach, says "CRDTs are easy to implement wrong, so probably don't roll your own".
- **The limit:** [LoRe](https://arxiv.org/abs/2304.07133) says causal consistency can't keep a rule such as a cap on vacation days, which needs the phones to coordinate. The source of keeping such a rule on a server.
- **No benchmark found** compares a bespoke CRDT with Yjs.

## The contracts, and the tests that prove them

Each contract has a test on the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448), in `src/domain/room/roomChanges.property.test.ts` and `roomChanges.test.ts`. #448's description lists the bug planted for each, and which tests caught it. On 2026-12-16 this sidecar said so too, when only about half had one.

## What the review changed

The owner asked in the same session: "i wan't you to very thoroughly review 448 and 456", then "yes, make the fixes on both pull requests". On 2026-12-17:

- **"Skip what it doesn't know" became "Hold what it can't read".** The first rule lost a change for good: the copy's version said it had the change, so nothing sent it again after the app updated. [Evolu](https://www.evolu.dev/docs/migrations) does the same: unknown data is quarantined, and "it still syncs to other devices".
- **"Never reuse a writer id" now says how.** It had also asked that a reuse still pick one write on every copy, which versions can't do. [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows two copies with "identical version vectors, even though they have delivered different sets of updates".
- **"Hide what a removal affects; don't delete it" became dropping it.** It contradicted "Keep removal flags, never the values they removed".
- **A far-future stamp:** [Hybrid logical clocks](https://cse.buffalo.edu/tech-reports/2014-04.pdf) "ignore reception of messages" too far ahead of the receiver's clock. Kleppmann's paper asks that refusing be "a deterministic function of the update itself", or copies differ. Hence the rule against refusing by the receiver's clock.

## How to change the shape later

The owner asked in the same session: "then investigate a migration strategy given that clients may hold old versions of rooms". Findings of 2026-12-17:

- **The first version was too strict.** It kept every released kind and format readable for good, and never changed one. The owner answered: "the migration strategy seems a bit extreme. can you propose one that has some flexibility in how it's followed. i mean, never updating or changing existing fields is pretty crazy and is going to limit development." Those rules suit a library whose users can't be updated. The owner approved the present ones: "yes, update 456 with the flexible rules".
- **90 days** is the session's suggestion, which the owner approved with those rules. Nothing was measured.
- **One whole number, not semver.** The owner asked "should we use semver?" An app asks only whether it can read a room. A minor version would say an older app still can, but it would drop the fields it doesn't know while claiming the version that held them.
- **A reset is a proposal, not built or tried.** It needs the server to decide, and phones can't sync with each other across one. It may need a second number on each room, counting its resets.
- **Old rooms last far longer than old apps here.** The app has no service worker, so an old app lives only until its tab reloads. A room in a phone's storage has no such end.
- **A converter must agree with the merge.** A phone may convert before or after it syncs, and its version says the same either way. Tried on #448's generated copies:
  - turning claims into shares, row by row, agreed over 500 runs;
  - splitting the exchange into one rate per currency failed on the 14th. The copy that merged first had already lost one of the rates, so the two would have differed for good.
- **What others do:**
  - Upgrade on read, not on write: [Cambria](https://www.inkandswitch.com/cambria/), and [Jazz](https://jazz.tools/docs/schemas/migrations), where "nothing on disk is rewritten when you ship a new schema".
  - Only add, never rename, remove or retype: Evolu.
  - Keep old and new records apart by version, and don't backfill, since offline phones bring old data back: [Ditto](https://docs.ditto.live/best-practices/schema-versioning).
  - Write each migration as one fixed change, the same on every device: [Automerge](https://automerge.org/docs/cookbook/modeling-data/). Converting on read needs no change at all.
  - Ask the person to refresh: [tldraw](https://tldraw.dev/docs/sync).
- **Not taken:**
  - **Only adding, for good,** as Evolu does: the owner wants to change fields.
  - **Letting an old app read a newer shape,** as Cambria's and Jazz's two-way translations do. Each needs a translation back, which can drop values, and a reload already updates the app.
  - **Migrating as a recorded change,** as Automerge does. Phones that migrate at different times would stamp it differently.
- **The room's current Yjs document isn't covered.** [Sync](sync.md#changing-the-documents-shape) lets its shape change without a migration in alpha.

## Sources

Read on 2026-12-16 and 2026-12-17, each in full or in the parts cited, the local-first essay and the web pages by a reading agent.

- **Shapiro, Preguiça, Baquero and Zawirski,** ["Conflict-free Replicated Data Types"](https://inria.hal.science/inria-00609399), SSS 2011, read in [a copy at Tufts](https://www.cs.tufts.edu/~nr/cs257/archive/marc-shapiro/CRDTs_SSS-2011.pdf): a state merged by a join, a least upper bound, converges in any order and grouping, and when repeated. Each change must only move the state up. The source of "Merge as a join".
- **Almeida, Shoker and Baquero,** ["Delta State Replicated Data Types"](https://arxiv.org/abs/1603.01529), 2018: a copy may join only part of another's state when it already holds what came before that part. The source of syncing by difference, and of holding back a change whose earlier ones haven't arrived.
- **Roh, Jeon, Kim and Lee,** ["Replicated abstract data types"](https://doi.org/10.1016/j.jpdc.2010.12.006), JPDC 2011: RGA lists an insert after the element its replica saw. It puts the later of two inserts after one element closer to it; the room puts the earlier closer, so people who join at once stay in stamp order. The source of the list order and "Keep the view still".
- **Kevin Jahns,** ["Are CRDTs suitable for shared editing?"](https://blog.kevinjahns.de/are-crdts-suitable-for-shared-editing/) and Yjs's [INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md): metadata kept per run of edits, and a deleted item's content dropped where garbage collection is on. The source of "Grow with the rows, not the edits".
- **Yjs's documentation:** [document updates](https://docs.yjs.dev/api/document-updates) are commutative, associative and idempotent, and sync by state vector. Its [FAQ](https://docs.yjs.dev/api/faq) makes a new client id for every session, and warns that two live documents sharing one "might get permanently corrupted". The sources of "Sync by difference" and "Never reuse a writer id".
- **y-indexeddb** [source](https://raw.githubusercontent.com/yjs/y-indexeddb/master/src/y-indexeddb.js): replaces its stored updates with the whole document once 500 accumulate. The source of "Compact safely".
- **Hocuspocus's** [hooks](https://tiptap.dev/docs/hocuspocus/server/hooks.md) and **JupyterLab's** [issue #243](https://github.com/jupyterlab/jupyter-collaboration/issues/243): production users add authentication and persistence around Yjs. Replacing a document's whole content grew it by the file's size each time.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs failed on "false assumptions about the execution environment". The source of "Survive the network".
- **Kleppmann, Wiggins, van Hardenberg and McGranaghan,** ["Local-first software"](https://www.inkandswitch.com/local-first/), Onward! 2019: data that works offline and syncs with any peer. The source of the owner's direction.

## Measured on the spike

- **A listing that redid its search at every level** took over 7.5 seconds for a room of 1,000 people, each joined after the last. The test for "Stay fast as it grows" caught it; grouping rows once fixed it.
