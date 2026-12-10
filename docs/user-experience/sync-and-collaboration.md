# Sync and collaboration

How a screen shows a room that several phones change at once, online or offline. [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room) is the principle behind it. How the room's data is read and written is in [Sync](../engineering/sync.md).

## Your own changes

A change a person makes is applied to this phone's copy of the room at once, and it stays. No server approves it, so it can't be refused or rolled back. Offline, the phone keeps the change and sends it on reconnecting.

- **Show the result of a person's change at once.**
- **Design no pending, saving or failed-to-save state for a change to the room,** and no spinner or "Saving…" for one.
- **Word the offline state** as [Feedback and states](feedback-and-states.md#states) says.

## Other people's changes

Every phone ends up with the same room once it has the same changes. Changes made at the same time merge on their own, with no conflict to resolve.

- **Design no conflict dialog.**
- **Show who changed a value where two people could change it at the same time.** Only one change to the same value survives, and it's the same one on every phone.
- **Show two people claiming the same item as splitting it.** Each person's claim is kept apart, so both count.
- **Credit each claim to the person who made it,** where the table can see it.

## Presence

- **Show in presence only the people online right now,** in the order they arrived. Someone who leaves disappears.
- **Freeze and dim presence as it was while this phone is offline,** since this phone can't know who's there.
- **Keep a newcomer out of the room, and out of presence, until they've said who they are.** Show them which receipt they're joining first.

## Waiting

Only what needs the network or another phone waits, such as opening a room, or the screen before joining.

- **Aim to answer within about 400 ms,** as a guide, not a limit.
- **Show progress when something waits longer.**

## Changing this document

The reasons for these rules, their sources, and what was checked in the code are in [sync-and-collaboration.meta.md](sync-and-collaboration.meta.md). Read it only when changing or questioning a rule here.
