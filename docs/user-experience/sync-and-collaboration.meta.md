# Sync and collaboration: reasons and sources

Why [Sync and collaboration](sync-and-collaboration.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules serve [_one shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room), which the owner settled on 2026-12-10. How the room's data is read and written belongs to [Sync](../engineering/sync.md), so the document links there and restates none of it.

## The owner's direction

Given in the Claude Code session on 2026-12-10, while these documents were written: **"emphasise what Yjs and CRDTs give us, because it isn't really optimistic updates."** The first draft framed a person's own edits as optimistic updates. That framing implies a server that may refuse an edit, and so a pending state and a rollback. Neither exists here. The owner asked that each claim be checked against Sync and the code in `src/sync/`.

So the document says what the room does, and its rules follow from that:

- show a change's result at once;
- design no pending or failed-to-save state for an edit;
- show who changed what where edits at the same time can surprise;
- keep the Doherty threshold as a guide for what does wait, such as opening a room or the screen before joining.

## What was checked

Checked on 2026-12-10, against `src/sync/yjsProvider.ts` and `src/sync/receiptStore.ts`, with `yjs` 13.6, `y-indexeddb` 9 and `@liveblocks/yjs` 3.25.1.

- **A change is applied to this phone's copy at once.** The room's store writes straight to the Yjs document Liveblocks' provider gives it. No code waits for an answer before the snapshot changes.
- **Liveblocks relays and stores the updates; it doesn't approve them.** The app's Liveblocks endpoint decides who may enter a room, not which updates are kept.
- **Every copy converges.** Yjs is a CRDT: "As long as all changes eventually arrive, the documents will sync", and "The order in which document updates are applied doesn't matter" ([Yjs docs](https://docs.yjs.dev/)). This is strong eventual consistency.
- **Offline changes stay on the phone.** The provider persists each room's document to IndexedDB through `y-indexeddb`, and loads it before the room opens. y-indexeddb's page says it "Makes offline editing possible" ([y-indexeddb](https://docs.yjs.dev/ecosystem/database-provider/y-indexeddb)). On reconnecting, Liveblocks' Yjs provider sends the updates the other copies lack; that step is from the provider's documented role, not read in its code. That's why the offline message can say changes "will sync when you reconnect".
- **Changes at the same time merge with no conflict to resolve.** Yjs's shared types "automatically merge without merge conflicts" ([Yjs docs](https://docs.yjs.dev/)).
- **Two changes to the same key keep one value, the same on every copy.** Sync calls it last-writer-wins, in its rule against writing a repair back. Yjs's FAQ says "The ClientID is used for conflict resolution" ([FAQ](https://docs.yjs.dev/api/faq)). The docs read didn't say which write wins, so the document says only that one does, the same everywhere.
- **Two people's claims on one item both count.** The store keeps each claim under its own key, the item's id and the person's id together, in a `claims` map. Two people claiming the same item write different keys, so both survive, and the receipt's math splits the item between its claimants. One person's own claim, toggled on two phones at once, is one key, so one of the two wins.

## Presence

- **Online people only, frozen and dimmed while offline:** the owner's decisions on [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590787413), after [the decisions on who's in the room](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7590475830).
- **Nobody in the room until they've said who they are,** with the receipt they're joining shown first: the owner's decisions on [#339](https://github.com/DetweilerRyan/split/issues/339#issuecomment-7594429056), not built yet.
- **Credit for a claim** follows Figma's practice of showing who is changing what ([How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)). Showing who changed a contested value, rather than a conflict dialog, is a design choice. **(opinion)**

## Waiting

- **About 400 ms** is the [Doherty threshold](https://lawsofux.com/doherty-threshold/), from a 1982 study of mainframe response times. It's kept as a guide, not a limit.
- **Opening a room waits** for the IndexedDB copy to load, then connects in the background. The screen before joining is [#339](https://github.com/DetweilerRyan/split/issues/339)'s.
- **"No spinners"** for edits is Ink & Switch's local-first ideal ([local-first software](https://www.inkandswitch.com/essay/local-first/)), which the room meets for its own changes.
