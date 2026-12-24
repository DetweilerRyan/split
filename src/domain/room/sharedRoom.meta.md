# Shared room: reasons

The reasons for [the shared room](sharedRoom.readme.md). How it merges is [the shared document's](../../utils/shared-document/sharedDocument.meta.md).

## Why there's a shared room

- **It's a spike to replace the room's Yjs document with merge rules of our own, synced through Convex.** What that's for: more control over the database, room for CRDTs of our own and for queries across documents, and Convex's support for preview deployments.
- **The whole receipt is under the merge rules,** prices included. That's a preference over keeping the receipt outside the shared document.
- **It shows exactly what the Yjs room shows,** less who's here and whether the phone has a copy, so screens can move over unchanged. [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts) makes the same edits to both and compares them.

## How it's described

- **The room keeps `RoomEdit` and a `switch` over it,** which names the action for each kind of edit. The merge tests make edits as data, and the union is what makes the type check fail for a kind of edit with no test. The `switch` holds no logic.
- **Its details and an item's fields are `shared.unknown()`,** checked in the room's `select`. Their schemas need the room's currency, and are shared with the Yjs room in `roomSnapshot.ts`. Their names are still typed, so a misspelt write fails.
  - **Reopen when:** the Yjs room goes. Those schemas can then be split by part.
- **Only the amounts a person can set are checked against the description:** the bank charge and the two tips, each a `ChangeableAmount`.
  - **Gap:** leaving any other detail out of the description compiles, and it then shows as empty.
- **Who claims an item is a set inside the item,** resolved as a set is by default: a claim made as another phone takes it back stays.
  - **Why:** of a claim and its taking back made at once, neither was last. Keeping the claim loses nothing a person did on purpose, and they can take it back again.
  - **Option not taken: `shared.either`,** which the room had while a claim was a link: the phone whose id sorts last won, which is chance.
- **Removing someone takes back each claim the phone shows for them, in the same change.** Their id then isn't left in every item.
  - **Cost:** a claim made for them without hearing of the removal stays stored. The room's `select` leaves out a claim by anyone it doesn't list, and a merge test's `always` rule holds it to that.
- **Someone removed can be added again under their id.** The engine no longer keeps an id out for good, and nothing in the app adds one twice on purpose.
  - **Cost:** a claim left stored for them, as above, would show again.
- **An edit that adds two people, or two items, under one id is refused here.** Each action reads the room as it was before its own writes, so the list would take both.

## People

- **A stored colour, and Yjs's order,** a preference for how colours and places behave once no server orders joins.
  - **Option not taken: a colour from a person's place in the list.** A late join then recolours people.
- **A tie between two people's colours is broken by the person's id.**
  - **Option not taken: the lowest colour.** Two people who joined at once, on phones listing the same people, then always shared one.
  - **Cost:** they still clash sometimes. With 3 people listed, two such joiners clash about one time in four.

## The exchange

- **The currency shown, its rate and its day are one value,** as in the Yjs room, so a merge never puts one phone's rate beside another's currency.
- **An edit can't set a rate without a currency.** The Yjs room's function takes one, but no screen sent it on 2026-12-17.

## The receipt's own details

- **No edit adds, changes or deletes an item, or sets the title, total, tax, service charge or currency.** The receipt stays as its room was made with it, as the Yjs room's does since `main`'s #499.
- **`setAmount` refuses a tip the receipt recorded,** as the Yjs room does.
  - **Cost:** the check is one phone's courtesy, as [every action's is](../../utils/shared-document/sharedDocument.meta.md#actions). A phone that hadn't yet heard the seed could write a tip, and every copy would then show it.
- **The time of purchase and the rate's date are held as what they are,** not as text. [The shared document's sidecar](../../utils/shared-document/sharedDocument.meta.md#dates-and-times) says why and how.
- **The website is held as text,** as the receipt wrote it. [The same sidecar](../../utils/shared-document/sharedDocument.meta.md#dates-and-times) says why.
- **Anything else in one of those three shows as `invalid`.** The Yjs room shows `invalid` for anything stored that doesn't read, so a screen says something is there. It comes from a broken phone, or a newer app's kind of value: in December 2026 no honest phone stored anything else there, since a seed is checked first, and the exchange is set from a date already read.
  - **Options not taken: text as `invalid` and anything else as `empty`, or all of it as `empty`.** Each shows "nothing there" for some of what is there and can't be read.
  - **Option not taken: reading text as a date when it reads as one.** One date would then have two stored forms.
