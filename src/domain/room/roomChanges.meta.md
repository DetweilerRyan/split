# Room changes: reasons

The reasons for [the room changes module](roomChanges.readme.md). Each description of its code below is as [#448](https://github.com/DetweilerRyan/split/pull/448) left it on 2026-12-16. The rules it follows, and their sources, are in [merge design's sidecar](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.meta.md).

## Asked for

- **The spike,** the owner's request in a Claude Code session on 2026-12-16: "start a spike". It followed the owner's reasons for leaving Liveblocks: "more control over the database", "the option to implement custom crdts and the query across documents", and Convex's "better support for preview deploys in vercel".
- **Copies that merge as equals,** the owner's direction in the same session: "i'd like to also encorporate yjs-style diff. Also, you're talking like our server is authoritative but i'd like our appraoch to be decentralized such that we can support as much a local first project as possible. also, in the future i want clients to be able to propegate updates peer to peer so as to minimize server load".
- **A stored colour, and Yjs's order,** the owner's choice in the same session. Not chosen: ordering by join stamp with colour from place, which recolours people after a late join; and Yjs's order with colour from place, which recolours people after two concurrent joins.
- **Colour ties broken by the person's id,** the owner's decision in the same session: "yes, break colour ties by person id". It answered whether people who join at once on phones listing the same people always share a colour: with ties broken by the lowest colour, they did. With 3 people listed, two such joiners now clash about one time in four. The cost: colours no longer follow a fixed sequence, so the first person isn't always the first colour.
- **These documents,** the owner's request in the same session: "add readme and meta sidecars to the roomchanges module". The module's long header comment moved into them.

## Decisions

- **Every field merges on its own,** so `mergeRooms` is a join: commutative, associative and idempotent. A copy can then merge with any other, in any pattern, which syncing phone to phone needs.
- **Changes carry their phone's sequence number, and each copy a version.** One counter per phone gives both dedupe and the diff. Its size grows with phones, not changes. Not taken: a list of every change id applied, which the server-ordered design kept and which grew forever.
- **A change waits for its phone's earlier ones,** so a version always means a phone's first changes. A diff found from versions then never skips a change.
- **A copy that dropped its log sends its whole room.** The merge is a join, so a whole room merges the same as the changes it holds. After merging one, a copy keeps the rest of its own log, so it can still send its own unsent changes one by one.
- **A removal hides its claims rather than deleting them.** Deleting them needed the room, which broke the join: a claim arriving after the removal would have been stored.
- **Ill-formed changes, and changes of an unknown kind, count as applied.** A phone's later changes then still apply, and every copy refuses the same ones.
- **Ties on a stamp, which need a reused phone id, pick the larger value as JSON.** Every copy then picks the same one, though neither is right.
- **Rooms list in time near their size.** The list order groups rows once and walks them with a stack. Its first version refiltered every row at each step, and listing 1,000 people, each joined after the last, took over 7.5 s.

## Options not taken

- **A server that orders changes,** the spike's first design, on 2026-12-16. A join made offline then never moved anyone the server listed. The owner's direction to decentralise replaced it.
- **Yjs stored in Convex,** whose rows are opaque bytes: no query across rooms, and no rules of our own.
- **A hybrid logical clock,** which adds wall time to each stamp and would bound a far-future stamp's damage. Worth adding before adopting the module.

## Measurements

Taken on #448 on 2026-12-16.

- **A bug planted for each contract** was caught by the property tests on at least 4 of 5 seeds, at 100 runs each. #448's description lists them.
- **Putting a join after the first person, not the last,** survived. It changes only how concurrent joins interleave, and breaks no stated rule.
- **Each race and network fault** shows in 13% to 70% of 1,000 generated runs.
- **A Convex trial** of the first design, against a self-hosted backend: 10.9 ms median from a write to a subscribed client, and about 131 writes a second to one room from three clients.
