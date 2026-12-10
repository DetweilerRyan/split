# Discovery index: reasons

Why the [discovery index](README.md) exists and is laid out as it is. Read this only when changing or questioning it.

- **A folder of its own, beside `docs/engineering/`.** The owner chose it on [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10, over a procedure in `docs/engineering/`.
  - **The case:** [#316](https://github.com/DetweilerRyan/split/issues/316) was designed before any code: job stories, a feature file, a Claude Design canvas, then Storybook. Along the way, library words had already reached the domain, and nothing routed a design-stage agent to the naming rule that came of it. The engineering index's triggers fire on naming a type or writing a component, after the states are already drawn.
  - **The two axes:** by phase, Discovery decides what to build and [Delivery](../delivery/README.md) turns the decision into merged code. By craft, [Engineering](../engineering/README.md) says how code is written and tested, which both phases use.
- **Discovery and Delivery are the issue's terms,** which the owner chose with the folder.
- **One procedure for now.** The issue suggests splitting out job stories or example mapping once there's more than a page's worth of either.
