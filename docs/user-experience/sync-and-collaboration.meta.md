# Sync and collaboration: reasons and sources

Why [Sync and collaboration](sync-and-collaboration.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules serve [_one shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room), which the owner settled on 2026-12-10. How the room's data is read and written belongs to [Sync](../engineering/sync.md), so the document links there and restates none of it.

## The owner's direction

Given in the Claude Code session on 2026-12-10, while these documents were written: **"emphasise what Yjs and CRDTs give us, because it isn't really optimistic updates."** The first draft framed a person's own edits as optimistic updates. That framing implies a server that may refuse an edit, and so a pending state and a rollback. Neither existed in the code on 2026-12-10. The owner asked that each claim be checked against Sync and the code. **(house choice)**

So the document says what the room does, and its rules follow from that:

- show a change's result at once **(house choice)**;
- design no pending or failed-to-save state for an edit **(house choice)**;
- keep the Doherty threshold as a guide for what does wait, such as opening a room or "the screen before joining", past wording for the joining screen. **(house choice)**

Later decisions, the same day, narrowed and settled parts of it:

- **Claims show whose claim each one is, not who tapped it** (the owner's). **(evidence)** checked in the code on 2026-12-10: the room stored only whose claim it was, and anyone could tap another person's chip. So no rule asks to show who changed a value, and _one shared table_ no longer promises credit for who changed what. **(house choice)**
- **Progress waits about 400 ms** (the coordinating session's call, from the owner's brief to keep Doherty as a guide). **(house choice)**
- **"Joining screen" replaced "the screen before joining"** in the fourth review of #353, on 2026-12-10, the glossary's one name for it. **(house choice)**
- **Which Yjs value wins stays unstated,** since no rule depends on it (the same session's call). **(house choice)**

## What was checked

- **(evidence)** checked in the code on 2026-12-10: a change applied to this phone's copy at once, Liveblocks relayed updates without approving them, and offline changes persisted locally.
- **Every copy converges.** Yjs is a CRDT: "As long as all changes eventually arrive, the documents will sync", and "The order in which document updates are applied doesn't matter" ([Yjs docs](https://docs.yjs.dev/)). This is strong eventual consistency. **(evidence)**
- **Offline changes stay on the phone.** y-indexeddb's page says it "Makes offline editing possible" ([y-indexeddb](https://docs.yjs.dev/ecosystem/database-provider/y-indexeddb)). **(evidence)** On reconnecting, Liveblocks' Yjs provider sends the updates the other copies lack; that step is from the provider's documented role, not read in its code, so it's unverified. **(evidence)** checked in the code on 2026-12-10: the offline message said changes "will sync when you reconnect", which this supports.
- **Changes at the same time merge with no conflict to resolve.** Yjs's shared types "automatically merge without merge conflicts" ([Yjs docs](https://docs.yjs.dev/)). **(evidence)**
- **Two changes to the same key keep one value, the same on every copy.** Sync calls it last-writer-wins, in its rule against writing a repair back. Yjs's FAQ says "The ClientID is used for conflict resolution" ([FAQ](https://docs.yjs.dev/api/faq)). **(evidence)** The docs read didn't say which write wins, so the document says only that one does, the same everywhere.
- **Two people's claims on one item both count.** **(evidence)** checked in the code on 2026-12-10: each claim had its own key, so both survived.
- **"Show the result of a person's change at once" was removed,** since _one shared table_ says it. Removed in the eleventh review of #353, on 2026-12-10. **(house choice)**

## Presence

- **Presence freezes and dims while this phone is offline,** since this phone can't know who's there. The reason moved here from the rule in the third review of #353, on 2026-12-10. **(house choice)**
- **Frozen presence also says in words that it's as of when this phone lost touch,** so dimming isn't its only cue, as _accessibility_'s invariant asks. The coordinating session's call in the fifteenth review of #353, on 2026-12-10. **(house choice)**
- **Presence freezes and dims while this phone is reconnecting, as when offline.** The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**
- **The section's descriptions moved here in the sixth review of #353, on 2026-12-10:** a change applies to this phone's copy at once, every phone ends up with the same room, and only what needs storage, the network or another phone waits. [What was checked](#what-was-checked) and [Waiting](#waiting) give their grounds. "Someone who leaves fades out" went too, since [Layout and motion](layout-and-motion.md#what-may-move) owns how things leave. **(house choice)**
- **Online people only, frozen and dimmed while offline:** the owner's decisions on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590787413), after [the decisions on who's in the room](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). **(house choice)**
- **Nobody in the room until they've said who they are,** with the receipt they're joining shown first: the owner's decisions on [#339](https://github.com/DetweilerRyan/split/issues/339#issuecomment-7594429056). **(house choice)**
- **Whose claim each one is** was what the room stored, when checked in the code on 2026-12-10, so it's what the screen can show truthfully. Figma shows who is changing what, from the session's knowledge of the product, not [the linked post](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/), which covers only the sync technology **(anecdote)**, unverified. On that date the room had no record of who tapped, so the rules don't ask to show it. Showing that, rather than a conflict dialog, is a design choice. **(opinion)**
- **Freezing and dimming are separate rules,** one instruction each. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**

## Waiting

- **About 400 ms** is the [Doherty threshold](https://lawsofux.com/doherty-threshold/), which the linked page says is a 1982 paper by Doherty and Thadani in the IBM Systems Journal. **(evidence)**, unverified: the original wasn't read. It's kept as a guide, not a limit.
- **Opening a room waits** for storage, not only the network. **(evidence)** checked in the code on 2026-12-10: the room loaded its stored copy, then connected.
- **"No spinners"** for edits is Ink & Switch's local-first ideal ([local-first software](https://www.inkandswitch.com/essay/local-first/)), which the room met for its own changes when checked in the code on 2026-12-10. **(opinion)**, as an essay's ideal.
- **Waiting serves _honest interface_,** since it's about showing what's true while something loads. _One shared table_ no longer fit it. The coordinating session's call in the seventeenth review of #353, on 2026-12-10. **(house choice)**

## Splitting a claimed item

- **The document's rule to show two claims on one item as a split** rests on the data layout checked above on 2026-12-10: each claim had its own key, so both survived and both counted. The layout belongs to [Sync](../engineering/sync.md), so the document leaves it out. **(evidence)**
