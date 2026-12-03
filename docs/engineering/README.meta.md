# Engineering index: reasons

Why the [engineering index](README.md) lists what it does, beyond its procedures. Read this only when changing or questioning it. Following the procedures needs nothing from this file.

## Next.js's guides

- **The owner's choice,** on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393511168): "Find a different doc to put it in, consider the engineering readme." An earlier commit had put the line in code design principles.
- **Why a row:** the index is a table of documents with when to read each, and its last step keeps rules out of it. Next's guides are a document, so a row points to them without adding a rule.
- **Why the guides:** Next 16 ships docs matching its version in `node_modules/next/dist/docs/`. Its APIs may differ from what an agent learned in training.
- **Why not Next's own block:** by default, `next dev` appends a block to `AGENTS.md` when it detects an agent, and re-adds it if removed. `AGENTS.md` is a maintained map whose rules have reasons in sidecars. The owner chose `agentRules: false` in `next.config.ts` on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393396470).
