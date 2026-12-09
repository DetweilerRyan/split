---
name: write-stories
description: Write Storybook stories for a component in this repository, one per state a person can see. Use when creating or changing a component's look, or when asked for stories.
---

<!-- Edited from the `write-stories` text that `storybook` 11.0.3 prints with
`npx storybook skills write-stories`, under the MIT license in ../LICENSE.storybook.
.claude/skills/README.md says how it differs and how to update it. -->

Follow [Stories](../../../docs/engineering/stories.md) for every story. Where this skill and that document differ, the document wins.

## Before you write

- **Storybook is installed already.** Never install, upgrade or add a Storybook package or addon, even when asked to set Storybook up. Adding or updating a dependency is the owner's decision, as [dependencies](../../../docs/engineering/dependencies.md) says.
- **Read the component and its browser test first,** to find each state a person can see.

## Writing the stories

- **Give every component you create or change a story per state:** each variant, and empty, long text, a value that didn't decode, and an error.
- **Use realistic data.** Build the room's data through its schemas, or a `<module>.testing.ts` helper such as `roomSnapshotOf`.
- **Import `Meta` and `StoryObj` from `@storybook/nextjs-vite`,** and `fn` and `expect` from `storybook/test`.
- **Write the meta as `const meta = { component, args } satisfies Meta<typeof Component>`,** and type each story `StoryObj<typeof meta>`.
- **Leave `title` out,** so Storybook names the story from its path.
- **Never export a story under a global's name,** such as `Error`. Export `ErrorState`, and set `name: 'Error'`.
- **Pass every callback as `fn()`.**
- **Pass a store, service, clock or browser API as a plain fake,** since a story is a composition root.
- **Never mock one of the repository's modules,** with `sb.mock`, `vi.mock` or anything else.
- **Never fake the network.** Leave out a story that would need it, and say which in your answer. Don't add MSW or any other package.

## `play` functions

- **Add a `play` only when it proves something the render doesn't:** an interaction, a callback being called, or a state shown in an ARIA attribute.
- **Take `canvas` and `userEvent` from the play's arguments:** `play: async ({ canvas, userEvent, args }) => { ... }`. Don't wrap `canvas` in `within()`.
- **Find elements by role and accessible name,** then by label or text, as [Testing conventions](../../../docs/engineering/testing/testing-conventions.md#what-a-test-checks) says.
- **Assert the exact text a person reads,** or that `args.onX` was called with the exact values.
- **Pass `userEvent.click` no options.** To check a disabled element, assert `toBeDisabled()` instead of clicking it.

## When you're done

Run `/test-stories`, then the [definition of done](../../../AGENTS.md#definition-of-done).
