# Sync and collaboration

How a screen shows a room that several phones change at once, online or offline. Each section applies the [design principles](design-principles.md) it names. How the room's data is read and written is in [Sync](../engineering/sync.md).

## Your own changes

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

A change a person makes is applied to this phone's copy of the room at once. No server approves it, so nothing refuses or rolls it back. Someone else's change to the same value can still replace it. Offline, the phone keeps the change and sends it on reconnecting.

- **Show the result of a person's change at once.**
- **Design no pending, saving or failed-to-save state for a change to the room,** and no spinner or "Saving…" for one.
- **Word the offline state** as [Feedback and states](feedback-and-states.md#states) says.

## Other people's changes

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

Every phone ends up with the same room, and changes made at the same time merge on their own.

- **Design no conflict dialog.**
- **Show two people claiming the same item as splitting it.**
- **Show whose claim each one is,** where the table can see it.

## Presence

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show in presence only the people online right now,** in the order they arrived. Someone who leaves disappears.
- **Freeze and dim presence as it was while this phone is offline,** since this phone can't know who's there.
- **Keep a newcomer out of the room, and out of presence, until they've said who they are.** Show them which receipt they're joining first.

## Waiting

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

Only what needs storage, the network or another phone waits, such as opening a room, or the screen before joining.

- **Aim to answer within about 400 ms,** as a guide, not a limit.
- **Show progress only after about 400 ms.**

## Known exceptions

- **A newcomer enters the room before saying who they are.** [#339](https://github.com/DetweilerRyan/split/issues/339) builds the screen before joining. Its design decides whether that screen reuses the identity picker.
- **The room's loading screen shows progress at once** (`app/r/[room]/loading.tsx`), not after about 400 ms. [#346](https://github.com/DetweilerRyan/split/issues/346) fixes it.

## Changing this document

The reasons for these rules, their sources, and what was checked in the code are in [sync-and-collaboration.meta.md](sync-and-collaboration.meta.md). Read it only when changing or questioning a rule here.
