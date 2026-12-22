# Shared room: reasons

The reasons for [the shared room](sharedRoom.readme.md), as [#448](https://github.com/DetweilerRyan/split/pull/448) left it on 2026-12-17. How it merges is [the shared document's](../../utils/sharedDocument.meta.md).

- **A spike,** the owner's request in a Claude Code session on 2026-12-16: "start a spike". It followed the owner's reasons for leaving Liveblocks: "more control over the database", "the option to implement custom crdts and the query across documents", and Convex's "better support for preview deploys in vercel".
- **The whole receipt,** the owner's answer on 2026-12-17 to whether prices and the rest should join the merge rules: "do it".
- **It shows exactly what the Yjs room shows,** less who's here and whether the phone has a copy, so screens can move over unchanged. [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts) makes the same edits to both and compares them.
- **A stored colour, and Yjs's order,** the owner's choice in that session. Not chosen: a colour from a person's place, which recolours people after a late join.
- **Colour ties broken by the person's id,** the owner's decision: "yes, break colour ties by person id". With ties broken by the lowest colour, two people who joined at once on phones listing the same people always shared one. With 3 people listed, two such joiners now clash about one time in four.
- **The currency shown, its rate and its day are one value,** as in the Yjs room, so a merge never puts one phone's rate beside another's currency.
- **An edit can't set a rate without a currency.** The Yjs room's function takes one, but no screen sends it.
- **The receipt stays as its room was made with it,** since `main`'s #499: no edit adds, changes or deletes an item, or sets the title, total, tax, service charge or currency. What still changes is the people, their claims, the exchange, the bank charge, and a tip the receipt didn't record. The owner pointed the stack at it on 2026-12-22: "main as moved and includes the prunin of receipt editing features which should simply the work here". `setAmount` took `setDetails`' place.
- **`setAmount` refuses a tip the receipt recorded, as the Yjs room does.** The seed stores which tips it recorded, as `tipsRecorded`. The check is one phone's courtesy: a phone that hadn't yet heard the seed could write a tip, and every copy would then show it.
