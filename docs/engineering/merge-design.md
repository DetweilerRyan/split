# Merge design

How to keep data that several phones change offline and merge later. [Sync](sync.md) covers the room's current Yjs document.

## Where the hard parts are solved

- **Build on the [shared document](../../src/utils/shared-document/sharedDocument.readme.md).** Don't write another CRDT, or a merge function of your own.
- **Put the business in a module on top of it,** as [`sharedRoom.ts`](../../src/domain/room/sharedRoom.readme.md) does. That module only turns edits into writes, and a copy into what's shown.
- **Test that module with [`describeMerging`](testing/merge-testing.md).** `npm run lint` fails without it.
- **Add to the shared document only what two uses need,** or what can't be built from its pieces. Ask the owner first: every phone must agree on how it merges.

## Design the data

- **Write what the person meant,** such as "Ana claims the fries", not "toggle this claim". It then means the same against any copy.
- **Choose a part for each thing** from [Describing a document](../../src/utils/shared-document/sharedDocument.readme.md#describing-a-document).
- **Record what the person saw when it matters to the result.** For example, a person keeps the colour their phone picked.
- **Decide what people see when two changes race, and say so in the module's README.**
- **Keep a rule that limits a total, such as a seat count, on a server.** For any other rule about the whole document, show the problem, such as claims that exceed the total.
- **Never read the clock or a random number to decide a merge.** Copies would disagree.

## Changing this document

The reasons for these rules and their sources are in [merge-design.meta.md](merge-design.meta.md). Read it only when changing or questioning a rule here.
