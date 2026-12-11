# Sync: reasons and sources

Why [sync.md](sync.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** not a section of [types and schemas](types-and-schemas.md), as the owner asked in review of [#152](https://github.com/DetweilerRyan/split/pull/152), [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7173455716): "let's create a new sync.md doc instead of puting the new yjs validation apporach in types-and-schemas". It's about reading a peer-written CRDT document, which has rules of its own, such as never writing a repair back, that aren't about types.

## Reading the document

- **Asked for** by the owner in the session on 2026-11-25: "i'd like us to leverage zod as much as possible for validation, parsing and refinment. spike out using zod 4's .catch()". The spike replaced the hand-written readers for text and numbers with schemas, and the owner adopted it: "adpot it", [recorded on #152](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7172534333).
- **Cost:** about 5 times the hand-written reads, measured in the spike with 12 people and 200 items. A rebuild went from 0.35 ms to 1.8 ms, and nearly all of it is zod's parse, mostly the `.catch()` path for missing fields, not `toJSON()`. That's far inside a 16 ms frame even on every keystroke, and real receipts are much smaller. Reopen this if a room grows large enough for a rebuild to show.
- **A free-text field keeps its raw text, and an enum-like field falls back,** since the owner's decision of 2026-11-30, [recorded on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530). Before the store read through the codecs, every malformed value read as its fallback. [Types and schemas' sidecar](types-and-schemas.meta.md#values-with-rules) gives the reasons.
- **Infinity read as 0,** since zod 4's `z.number()` refuses it. Before, the hand-written reader returned it. An infinite amount is no amount. Since the store read through the codecs, an infinite amount reads as invalid, with `Infinity` as its text, and a rate as none; a colour still reads it as 0.
- **Each map is a `getMap<unknown>`.** `getMap<Y.Map<unknown>>` claimed every entry was a map, and Yjs doesn't check it. The reads already checked with `instanceof`. Two writes didn't, and threw on an entry that isn't a map; they were changed to skip it.
- **An item's order reads through `numberOrZeroSchema`,** as [the store's plan](https://github.com/DetweilerRyan/split/issues/183#the-prs) says. A non-number had read as `NaN`, which made the sort fall back to ids and could break its order. Numeric text now reads as its number and anything else as 0, and a missing order as 999, as before.
- **A participant's colour is a whole number of at least 0.** Anything else reads as 0, so the peer list always picks a colour.
- **A malformed id is left out with a warning,** as [#124](https://github.com/DetweilerRyan/split/issues/124) decided.
- **Never writing repairs back** comes from research in the same session: the [Yjs forum's thread on migrations](https://discuss.yjs.dev/t/what-is-the-correct-way-to-apply-document-migrations/2321) reports repairs and migrations racing between peers under last-writer-wins, with the winner effectively random. [Loro's maintainer](https://github.com/loro-dev/loro/discussions/314) argues that validation belongs in the app layer, since refusing updates can break a CRDT's consistency.

## Changing the document's shape

- **Renaming or removing a field, or changing its encoding, needs no migration,** since the owner's alpha decisions of 2026-12-10, on [#329](https://github.com/DetweilerRyan/split/issues/329). The owner is the only user, and the app makes no promise to stay stable between releases. Old rooms and IndexedDB copies may then read as empty, unreadable or reset.
- **What it replaced:** "Change the document's shape by adding fields, never by renaming or removing one", because peers on older versions and copies in IndexedDB still read and write the old keys. It came from the same research as never writing repairs back. The alpha decisions assume every peer runs the latest deploy.
- **What stays:** every rule for reading a value safely. Fields that never fail to parse also guard against a malformed or hostile peer, which a single user and a single version don't rule out.
- **What would reopen it:** users other than the owner, or a promise that rooms survive a release.

## Writing the document

- **Writes take decoded values, and encode them through the codec,** as [#183's plan](https://github.com/DetweilerRyan/split/issues/183#the-prs) says: "`setMeta` and `updateItem` tie each field to its type, and encode through the codec." Before, a write took any text or number, so a caller could store a value the field's rules refuse.
- **None stays `''` or 0,** rather than a deleted key or `null`, as [settled by research](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840). A deleted key can come back from an offline device that rejoins late. That reason stands in alpha. A second reason, that `''` and 0 leave the document's form unchanged for older versions, was dropped by the alpha decisions, which assume every peer runs the latest deploy.
- **A number whose 0 is a value writes none as `''`,** since the receipt's printed total was added. A total of 0 is a real total, such as a fully discounted meal, so 0 can't also mean "no total". A deleted key was ruled out for the reason above. That every older version ignores the field no longer matters, since the alpha decisions.
- **A write throws on a value its codec refuses,** through `encode`, rather than dropping it through `safeEncode`. A write takes a decoded value, so a refused one is a programming mistake, best found loudly. The session of 2026-12-01 checked that zod 4.6.7's `encode` throws a `ZodError` ([settled by research](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840)).
