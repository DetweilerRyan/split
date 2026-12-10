# Sync and collaboration: reasons and sources

Why [Sync and collaboration](sync-and-collaboration.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules serve [_one shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room), which the owner settled on 2026-12-10. How the room's data is read and written belongs to [Sync](../engineering/sync.md), so the document links there and restates none of it.

## The owner's direction

Given in the Claude Code session on 2026-12-10, while these documents were written: **"emphasise what Yjs and CRDTs give us, because it isn't really optimistic updates."** The first draft framed a person's own edits as optimistic updates. That framing implies a server that may refuse an edit, and so a pending state and a rollback. Neither exists here. The owner asked that each claim be checked against Sync and the code in `src/sync/`. **(house choice)**

So the document says what the room does, and its rules follow from that:

- show a change's result at once **(house choice)**;
- design no pending or failed-to-save state for an edit **(house choice)**;
- keep the Doherty threshold as a guide for what does wait, such as opening a room or the screen before joining. **(house choice)**

Later decisions, the same day, narrowed and settled parts of it:

- **Claims show whose claim each one is, not who tapped it** (the owner's). The room stores only whose claim it is, under the item's and the person's ids, and anyone can tap another person's chip. So no rule asks to show who changed a value, and _one shared table_ no longer promises credit for who changed what. **(house choice)**
- **Progress waits about 400 ms** (the coordinating session's call, from the owner's brief to keep Doherty as a guide). **(house choice)**
- **"Joining screen" replaced "the screen before joining"** in the fourth review of #353, on 2026-12-10, the glossary's one name for it. **(house choice)**
- **Which Yjs value wins stays unstated,** since no rule depends on it (the same session's call). **(house choice)**

## What was checked

Checked on 2026-12-10, against `src/sync/yjsProvider.ts` and `src/sync/receiptStore.ts`, with `yjs` 13.6, `y-indexeddb` 9 and `@liveblocks/yjs` 3.25.1.

- **A change is applied to this phone's copy at once.** The room's store writes straight to the Yjs document Liveblocks' provider gives it. No code waits for an answer before the snapshot changes. **(evidence)**
- **Liveblocks relays and stores the updates; it doesn't approve them.** The app's Liveblocks endpoint decides who may enter a room, not which updates are kept. **(evidence)**
- **Every copy converges.** Yjs is a CRDT: "As long as all changes eventually arrive, the documents will sync", and "The order in which document updates are applied doesn't matter" ([Yjs docs](https://docs.yjs.dev/)). This is strong eventual consistency. **(evidence)**
- **Offline changes stay on the phone.** The provider persists each room's document to IndexedDB through `y-indexeddb`, and loads it before the room opens. y-indexeddb's page says it "Makes offline editing possible" ([y-indexeddb](https://docs.yjs.dev/ecosystem/database-provider/y-indexeddb)). **(evidence)** On reconnecting, Liveblocks' Yjs provider sends the updates the other copies lack; that step is from the provider's documented role, not read in its code, so it's unverified. That's why the offline message can say changes "will sync when you reconnect".
- **Changes at the same time merge with no conflict to resolve.** Yjs's shared types "automatically merge without merge conflicts" ([Yjs docs](https://docs.yjs.dev/)). **(evidence)**
- **Two changes to the same key keep one value, the same on every copy.** Sync calls it last-writer-wins, in its rule against writing a repair back. Yjs's FAQ says "The ClientID is used for conflict resolution" ([FAQ](https://docs.yjs.dev/api/faq)). **(evidence)** The docs read didn't say which write wins, so the document says only that one does, the same everywhere.
- **Two people's claims on one item both count.** The store keeps each claim under its own key, the item's id and the person's id together, in a `claims` map. Two people claiming the same item write different keys, so both survive, and the receipt's math splits the item between its claimants. One person's own claim, toggled on two phones at once, is one key, so one of the two wins. **(evidence)**
- **"Show the result of a person's change at once" was removed,** since _one shared table_ says it. Removed in the eleventh review of #353, on 2026-12-10. **(house choice)**

## Presence

- **Presence freezes and dims while this phone is offline,** since this phone can't know who's there. The reason moved here from the rule in the third review of #353, on 2026-12-10. **(house choice)**
- **Presence freezes and dims while this phone is reconnecting, as when offline.** The coordinating session's call in the sixth review of #353, on 2026-12-10. The domain's `reconnecting` state already keeps who was here (`peopleHeldBy` in `roomSnapshot.ts`), but `whoIsHereDisplay.ts` doesn't dim it, so that's a known exception. **(house choice)**
- **The section's descriptions moved here in the sixth review of #353, on 2026-12-10:** a change applies to this phone's copy at once, every phone ends up with the same room, and only what needs storage, the network or another phone waits. [What was checked](#what-was-checked) and [Waiting](#waiting) give their grounds. "Someone who leaves fades out" went too, since [Layout and motion](layout-and-motion.md#what-may-move) owns how things leave. **(house choice)**
- **Online people only, frozen and dimmed while offline:** the owner's decisions on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590787413), after [the decisions on who's in the room](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830). **(house choice)**
- **Nobody in the room until they've said who they are,** with the receipt they're joining shown first: the owner's decisions on [#339](https://github.com/DetweilerRyan/split/issues/339#issuecomment-7594429056), not built yet. **(house choice)**
- **Whose claim each one is** is what the room stores, so it's what the screen can show truthfully. Figma shows who is changing what, from the session's knowledge of the product, not [the linked post](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/), which covers only the sync technology **(anecdote)**, unverified. The room has no record of who tapped, so it doesn't. Showing that, rather than a conflict dialog, is a design choice. **(opinion)**

## Waiting

- **About 400 ms** is the [Doherty threshold](https://lawsofux.com/doherty-threshold/), which the linked page says is a 1982 paper by Doherty and Thadani in the IBM Systems Journal. **(evidence)**, unverified: the original wasn't read. It's kept as a guide, not a limit.
- **Opening a room waits** for the IndexedDB copy to load, then connects in the background. So the document says storage, not only the network, can make something wait. The screen before joining is [#339](https://github.com/DetweilerRyan/split/issues/339)'s. **(evidence)**
- **"No spinners"** for edits is Ink & Switch's local-first ideal ([local-first software](https://www.inkandswitch.com/essay/local-first/)), which the room meets for its own changes. **(opinion)**, as an essay's ideal.

## Splitting a claimed item

- **The document's rule to show two claims on one item as a split** rests on the data layout above: each claim is its own key, so both survive and both count. The layout belongs to [Sync](../engineering/sync.md) and `src/sync/receiptStore.ts`, so the document leaves it out. **(evidence)**

## Known exceptions

- **The screen before joining isn't built,** so a newcomer enters before saying who they are, until [#339](https://github.com/DetweilerRyan/split/issues/339) merges. The owner asked for it to be listed in the document, not only here. Whether that screen reuses the identity dialog's content is left to #339's design, the coordinating session's call in the second review of #353, on 2026-12-10. **(evidence)**
- **The loading screen shows "Restoring this room…" at once** (`app/r/[room]/loading.tsx`), where the rule waits about 400 ms. The post-merge review of 2026-12-10 found it, and #346 was widened for it. **(evidence)**
