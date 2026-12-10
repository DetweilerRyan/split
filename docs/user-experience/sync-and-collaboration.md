# Sync and collaboration

How a screen shows a room that several phones change at once, online or offline. Each section applies the [design principles](design-principles.md) it names. How the room's data is read and written is in [Sync](../engineering/sync.md).

## Your own changes

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Design no pending, saving or failed-to-save state for a change to the room,** and no spinner or "Saving…" for one.
- **Word the offline state** as [Feedback and states](feedback-and-states.md#states) says.

## Other people's changes

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room).

- **Design no conflict dialog.**
- **Show two people claiming the same item as splitting it.**
- **Show whose claim each one is,** where the table can see it.

## Presence

Serves [_One shared table_](design-principles.md#7-one-shared-table-everyone-sees-the-same-room) and [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Show in presence only the people whose phones are online right now,** in the order they arrived.
- **Freeze presence as it was while this phone is reconnecting or offline.**
- **Dim frozen presence.**
- **Say in words that frozen presence is as of when this phone lost touch.**
- **Keep a newcomer out of presence until they've said who they are.**
- **Show a newcomer which receipt they're joining on the joining screen.**

## Waiting

Serves [_Honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works).

- **Aim to show what a wait produces within about 400 ms.**
- **Wait about 400 ms before showing progress.**

## Changing this document

The reasons for these rules, their sources, and what was checked in the code are in [sync-and-collaboration.meta.md](sync-and-collaboration.meta.md). Read it only when changing or questioning a rule here.
