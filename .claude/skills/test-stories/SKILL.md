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
npx vitest run --project storybook --coverage.enabled=false SeatCounter.stories.tsx  # the story files whose path contains this
```

`npm test` runs them too, with the other projects. While `npm run storybook` runs, the MCP server's `test-run` tool runs them as well.

## When one fails

- **Read the error first.** A failure in several stories usually comes from `.storybook/preview.ts`, not the stories.
- **An axe failure names its rule and element,** with a link to Deque's page for the rule. Fix it as [Running them](../../../docs/engineering/stories.md#running-them) says.
- **"Click to debug the error directly in Storybook"** links to the story on port 6006. It works while `npm run storybook` runs.
- **Expect the TypeScript 7 warning** on every run. Don't act on it, as [Running them](../../../docs/engineering/stories.md#running-them) says.
