# Merge design: reasons and sources

Why [merge-design.md](merge-design.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## Why merge rules of our own

- **Copies merge as equals, with no server in charge, and sync by difference, as Yjs's do.** The app can then work local first, and phones can later pass changes to each other, which keeps load off the server.
- **Each field's merge rule is chosen for what the field means.** A bespoke merge knows what a change meant and what the person saw, which gets past some of a general-purpose CRDT's limits, [below](#where-a-bespoke-merge-beats-a-general-purpose-one).
- **Each promise that makes a merge fit for production has a test,** not only that copies end the same. [Merge testing](testing/merge-testing.md) says how.

## Where a bespoke merge beats a general-purpose one

General-purpose CRDTs such as Yjs merge any shape the same way, so they can't know what a change meant. The problems their users report, and how the shared document avoids each:

- **History that can't be cut.** Yjs keeps every insert's position, and "There can always be offline clients, so you can't safely wipe the history" ([forum](https://discuss.yjs.dev/t/clear-document-history-and-reject-old-updates/945)). A field whose rule is the latest write keeps one value, so state grows with rows. Compaction drops only the log, and a whole-state merge stands in for it.
- **Maps that grow with every write.** A Yjs map written about once a second grew about 30 MB a day ([forum](https://discuss.yjs.dev/t/document-growing-unbounded/3729)). The same field here is one stamped value.
- **No validation.** "YJS doesn't currently have anything like middleware" ([forum](https://discuss.yjs.dev/t/validation-security-and-middleware/2229)). A change can be checked from its own fields, the same way on every copy.
- **No migrations.** One user called migrations, "imo, the biggest glaring flaw with Yjs, and pretty much every local-first solution" ([forum](https://discuss.yjs.dev/t/what-is-the-correct-way-to-apply-document-migrations/2321)). A value is read through a schema with a fallback, and one an app doesn't know is kept and passed on.
- **Repair after the merge.** The room's Yjs document repairs the merged state when it's read ([Sync](sync.md)). A rule chosen per field makes the repair the merge itself: a removal hides its claims, rather than a reader deleting them.
- **Conflicts that need not exist.** A claim kept per item and person never conflicts with another person's claim. A shared list of claimants would.
- **What the person saw.** A general-purpose list can't know which colours a phone showed. A join that stores the colour it picked keeps it.

The rules that use this knowledge are in the [shared document](../../src/utils/shared-document/sharedDocument.readme.md), so a module built on it gets them. They're code and tests there, not prose here, so that keeping a merge right doesn't rest on documentation, prose and review alone.

## What others say of writing one's own

Read on 2026-12-16:

- **For it:**
  - [Weidner](https://www.cs.cmu.edu/~csd-phd-blog/2023/collaborative-data-design) builds an app's own CRDT from proven pieces, so it stays correct. The source of building on the shared document.
  - [Collabs](https://arxiv.org/abs/2212.02618), also Weidner's, says a programmer should choose what happens when one person deletes a row another is editing.
  - [Otter](https://techblog.atoms.co/p/protocol-buffer-crdts-outperforming) reports 90% less latency and 4 times less memory overhead than with Ditto. They're its own figures.
- **Against it:** [Ably](https://ably.com/blog/you-dont-need-crdts-for-collaborative-experiences), which sells another approach, says "CRDTs are easy to implement wrong, so probably don't roll your own".
- **The limit:** [LoRe](https://arxiv.org/abs/2304.07133) says causal consistency can't keep a rule such as a cap on vacation days, which needs the phones to coordinate. The source of keeping such a rule on a server.
- **No benchmark found** compares a bespoke CRDT with Yjs.

## Bugs a merge's own tests passed

On 2026-12-17, two reviews found these in the first module built this way, each passing its tests. The shared document's tests check each, for anything built on it:

- **A phone that reloaded after a failed save** reused sequence numbers, and its copy and the server's differed for good. [Kleppmann](https://martin.kleppmann.com/papers/bft-crdt-papoc22.pdf) shows two copies with "identical version vectors, even though they have delivered different sets of updates".
- **A change an older app skipped** was never applied after it updated.
- **A repeated join or item** hid rows, up to the whole list.
- **A tick of 2^53** made every later stamp equal, so a claim couldn't be undone. It's one reason stamps have no tick, as [the shared document's sidecar](../../src/utils/shared-document/sharedDocument.meta.md#no-clock-that-phones-share) says. [Hybrid logical clocks](https://cse.buffalo.edu/tech-reports/2014-04.pdf) "ignore reception of messages" too far ahead of the receiver's clock. Kleppmann's paper asks that refusing be "a deterministic function of the update itself", or copies differ.
- **Item ids such as `constructor`** threw, and a whole room was merged unchecked.

## How to change the shape later

The rules are in the READMEs of the [shared document](../../src/utils/shared-document/sharedDocument.readme.md#change-how-a-document-is-stored) and the [shared room](../../src/domain/room/sharedRoom.readme.md#change-what-a-value-means). Findings of 2026-12-17:

- **A kind or a format may change, and an old one stops being read after a time.**
  - **Option not taken: every released kind and format readable for good, and none ever changed.** Those rules suit a library whose users can't be updated. Here they'd stop fields changing as the app does.
- **90 days is a suggestion.** Nothing was measured.
- **The format is one whole number.** An app asks only whether it can read a room. The shared document keeps names an app doesn't know, so a new field needs no new number.
  - **Option not taken: semver.** One number answers the only question asked.
- **Old rooms last far longer than old apps here.** The app has no service worker, so an old app lives only until its tab reloads. A room in a phone's storage has no such end.
- **A converter must agree with the merge.** A phone may convert before or after it syncs, and its version says the same either way. Tried on the generated copies of the spike's first module:
  - turning claims into shares, row by row, agreed over 500 runs;
  - splitting the exchange into one rate per currency failed on the 14th. The copy that merged first had already lost one of the rates, so the two would have differed for good.
- **What others do:**
  - Upgrade on read, not on write: [Cambria](https://www.inkandswitch.com/cambria/), and [Jazz](https://jazz.tools/docs/schemas/migrations), where "nothing on disk is rewritten when you ship a new schema".
  - Only add, never rename, remove or retype: Evolu.
  - Keep old and new records apart by version, and don't backfill, since offline phones bring old data back: [Ditto](https://docs.ditto.live/best-practices/schema-versioning).
  - Write each migration as one fixed change, the same on every device: [Automerge](https://automerge.org/docs/cookbook/modeling-data/). Converting on read needs no change at all.
  - Ask the person to refresh: [tldraw](https://tldraw.dev/docs/sync).
- **Not taken:**
  - **Only adding, for good,** as Evolu does: fields need to change as the app does.
  - **Letting an old app read a newer shape,** as Cambria's and Jazz's two-way translations do. Each needs a translation back, which can drop values, and a reload already updates the app.
  - **Migrating as a recorded change,** as Automerge does. Phones that migrate at different times would stamp it differently.
- **The room's current Yjs document isn't covered.** [Sync](sync.md#changing-the-documents-shape) lets its shape change without a migration in alpha.

## Sources

Read on 2026-12-16 and 2026-12-17, each in full or in the parts cited, the local-first essay and the web pages by a reading agent.

- **Shapiro, Preguiça, Baquero and Zawirski,** ["Conflict-free Replicated Data Types"](https://inria.hal.science/inria-00609399), SSS 2011, read in [a copy at Tufts](https://www.cs.tufts.edu/~nr/cs257/archive/marc-shapiro/CRDTs_SSS-2011.pdf): a state merged by a join, a least upper bound, converges in any order and grouping, and when repeated. Each change must only move the state up. The source of merging each part on its own.
- **Almeida, Shoker and Baquero,** ["Delta State Replicated Data Types"](https://arxiv.org/abs/1603.01529), 2018: a copy may join only part of another's state when it already holds what came before that part. The source of syncing by difference, and of holding back a change whose earlier ones haven't arrived.
- **Roh, Jeon, Kim and Lee,** ["Replicated abstract data types"](https://doi.org/10.1016/j.jpdc.2010.12.006), JPDC 2011: RGA lists an insert after the element its replica saw. It puts the later of two inserts after one element closer to it; the room puts the earlier closer, so people who join at once stay in stamp order. The source of the list order.
- **Kevin Jahns,** ["Are CRDTs suitable for shared editing?"](https://blog.kevinjahns.de/are-crdts-suitable-for-shared-editing/) and Yjs's [INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md): metadata kept per run of edits, and a deleted item's content dropped where garbage collection is on. The source of dropping what a removal hides.
- **Yjs's documentation:** [document updates](https://docs.yjs.dev/api/document-updates) are commutative, associative and idempotent, and sync by state vector. Its [FAQ](https://docs.yjs.dev/api/faq) makes a new client id for every session, and warns that two live documents sharing one "might get permanently corrupted". The sources of syncing by version, and of a new phone id for each load.
- **y-indexeddb** [source](https://raw.githubusercontent.com/yjs/y-indexeddb/master/src/y-indexeddb.js): replaces its stored updates with the whole document once 500 accumulate. The source of compacting.
- **Hocuspocus's** [hooks](https://tiptap.dev/docs/hocuspocus/server/hooks.md) and **JupyterLab's** [issue #243](https://github.com/jupyterlab/jupyter-collaboration/issues/243): production users add authentication and persistence around Yjs. Replacing a document's whole content grew it by the file's size each time.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs failed on "false assumptions about the execution environment". The source of testing over a faulty network.
- **Kleppmann, Wiggins, van Hardenberg and McGranaghan,** ["Local-first software"](https://www.inkandswitch.com/local-first/), Onward! 2019: data that works offline and syncs with any peer. The source of merging as equals, local first.

## Measured

- **A long list has a test of its own.** On the spike, in December 2026, that test caught a listing that redid its search at every level: it took over 7.5 seconds for a room of 1,000 people, each joined after the last. Grouping rows once fixed it.
