---
name: test-stories
description: Run this repository's Storybook stories as tests, with their accessibility checks, and fix what fails. Use after writing or changing a story or a component that has stories.
---

<!-- Edited from the `test-stories` text that `storybook` 11.0.3 prints with
`npx storybook skills test-stories`, under the MIT license in ../LICENSE.storybook.
.claude/skills/README.md says how it differs and how to update it. -->

Each story runs as a test in the `storybook` Vitest project: it fails when it throws, its `play` fails, or axe finds a violation. [Stories](../../../docs/engineering/stories.md#running-them) says how they run.

## Running them

Run the stories from the repository root:

```sh
npx vitest run --project storybook --coverage.enabled=false                      # every story
npx vitest run --project storybook --coverage.enabled=false AppBar.stories.tsx   # the story files whose path contains this
```

`npm test` runs them too, with the other projects. While `npm run storybook` runs, the MCP server's `test-run` tool runs them as well.

## When one fails

- **Read the error first.** A failure in several stories usually comes from `.storybook/preview.ts`, not the stories.
- **Fix an axe violation your change caused in the component,** not in the story. Report the others.
- **Ask the owner before changing a colour** to fix a contrast violation.
- **Never change a story's `parameters.a11y`** to make a violation pass or fail.
- **Never mock one of the repository's modules,** or replace a global, to make a story pass. Pass a fake, as [Stories](../../../docs/engineering/stories.md#writing-one) says.
- **Never install or upgrade a package** to fix a failure. Ask the owner, as [dependencies](../../../docs/engineering/dependencies.md) says.
