# Workflow index: reasons

Why the [workflow index](README.md) is laid out as it is. Read this only when changing or questioning it. Following the procedures needs nothing from this file.

- **A diagram as well as the table.** The owner suggested a state machine diagram on [#47](https://github.com/DetweilerRyan/split/pull/47#discussion_r4653488713) on 2026-11-21. The table says when to read each procedure but not how work loops between them: revising goes back through review, and a ready pull request goes back to draft. The diagram shows that. It uses Mermaid because GitHub renders it in place, with no image to keep in step.
- **The diagram shows the order, not the rules.** Each arrow's condition is a short label; the rule behind it belongs to the procedure it leaves. If a procedure changes when work moves on, update the arrow's label to match, and keep the rule in the procedure.
- **Resuming isn't a state.** It is a way back in at whatever stage the work is in, so it is a sentence under the diagram rather than a node with arrows to every other node.
- **The procedures run in a Docker Sandbox, never the dev container.** The owner said so on [#239](https://github.com/DetweilerRyan/split/pull/239#discussion_r4786761630) on 2026-12-03: "these workflow docs are for agents running in the sandbox, they never run in the dev container." Starting work had told a dev container session to run `prepare-dependencies.sh` instead; that line was removed. The dev container is the owner's, for editing and reviewing agents' worktrees.
- **The ready arrow says "checks pass", not "checks and CI pass",** since [#329](https://github.com/DetweilerRyan/split/issues/329) made CI optional on a pull request.
