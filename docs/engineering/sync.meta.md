# Sync: reasons and sources

Why [sync.md](sync.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** not a section of [types and schemas](types-and-schemas.md), as the owner asked in review of [#152](https://github.com/DetweilerRyan/split/pull/152), [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7173455716): "let's create a new sync.md doc instead of puting the new yjs validation apporach in types-and-schemas". It's about reading a peer-written CRDT document, which has rules of its own, such as never writing a repair back, that aren't about types.

## Reading the document

- **Asked for** by the owner in the session on 2026-11-25: "i'd like us to leverage zod as much as possible for validation, parsing and refinment. spike out using zod 4's .catch()". The spike, [#152](https://github.com/DetweilerRyan/split/pull/152), replaced the hand-written `storedText` and `numberOrZero` with schemas, and the owner adopted it: "adpot it", [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7172534333).
- **Cost:** about 5 times the hand-written reads, measured on #152 with 12 people and 200 items. A rebuild went from 0.35 ms to 1.8 ms, and nearly all of it is zod's parse, mostly the `.catch()` path for missing fields, not `toJSON()`. That's far inside a 16 ms frame even on every keystroke, and real receipts are much smaller. Reopen this if a room grows large enough for a rebuild to show.
- **A free-text field keeps its raw text, and an enum-like field falls back,** since the owner's decision of 2026-11-30, [recorded on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530). Before #183's second pull request read the store through the codecs, every malformed value read as its fallback. [Types and schemas' sidecar](types-and-schemas.meta.md#values-with-rules) gives the reasons.
- **Infinity read as 0,** since zod 4's `z.number()` refuses it. Before, `numberOrZero` returned it. An infinite amount is no amount. Since #183's second pull request, an infinite amount reads as invalid, with `Infinity` as its text, and the rate as `null`; `colorIdx` still reads it as 0.
- **Each map is a `getMap<unknown>`,** since #183's fifth pull request. `getMap<Y.Map<unknown>>` claimed every entry was a map, and Yjs doesn't check it. The reads already checked with `instanceof`. Two writes didn't, and threw on an entry that isn't a map; they now skip it.
- **An item's order reads through `numberOrZeroSchema`,** since #183's fifth pull request, as [its plan](https://github.com/DetweilerRyan/split/issues/183#the-prs) says. A non-number had read as `NaN`, which made the sort fall back to ids and could break its order. Numeric text now reads as its number and anything else as 0, and a missing order as 999, as before.
- **A participant's colour is a whole number of at least 0,** since the same pull request. Anything else reads as 0, so the peer list's `% participantColors.length` always picks a colour.
- **Never writing repairs back, and adding fields rather than renaming them,** come from research in the same session: the [Yjs forum's thread on migrations](https://discuss.yjs.dev/t/what-is-the-correct-way-to-apply-document-migrations/2321) reports repairs and migrations racing between peers under last-writer-wins, with the winner effectively random. [Loro's maintainer](https://github.com/loro-dev/loro/discussions/314) argues that validation belongs in the app layer, since refusing updates can break a CRDT's consistency.

## Writing the document

- **Writes take decoded values, and encode them through the codec,** since #183's third pull request, as [#183's plan](https://github.com/DetweilerRyan/split/issues/183#the-prs) says: "`setMeta` and `updateItem` tie each field to its type, and encode through the codec." Before, a write took any text or number, so a caller could store a value the field's rules refuse.
- **None stays `''` or 0,** rather than a deleted key or `null`, as [settled by research](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840) for #183's third pull request. A deleted key can come back from an offline device that rejoins late. Keeping `''` and 0 also leaves the document's form unchanged for every version that reads it.
- **A write throws on a value its codec refuses,** through `encode`, rather than dropping it through `safeEncode`. A write takes a decoded value, so a refused one is a programming mistake, best found loudly. The session of 2026-12-01 checked that zod 4.6.7's `encode` throws a `ZodError` ([settled by research](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7321209840)).
