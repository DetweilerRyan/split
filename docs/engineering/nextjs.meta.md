# Next.js: reasons and sources

Why [nextjs.md](nextjs.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner asked on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7400571745): "make a dedicated next js doc that includes the pointer and is a placeholder for future guidelines we may come up with." Earlier commits had put the pointer in code design principles, then as a row of the engineering index ([comment](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393511168)).

## Next.js's guides

- **Why the guides:** Next 16 ships docs matching its version in `node_modules/next/dist/docs/`. Its APIs may differ from what an agent learned in training.
- **Why not Next's own block:** by default, `next dev` appends a block to `AGENTS.md` when it detects an agent, and re-adds it if removed. `AGENTS.md` is a maintained map whose rules have reasons in sidecars. The owner chose `agentRules: false` in `next.config.ts` on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393396470).
