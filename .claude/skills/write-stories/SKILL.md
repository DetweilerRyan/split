---
name: write-stories
description: Write Storybook stories for a component in this repository, one per state a person can see. Use when creating or changing a component's look, or when asked for stories.
---

<!-- Edited from the `write-stories` text that `storybook` 11.0.3 prints with
`npx storybook skills write-stories`, under the MIT license in ../LICENSE.storybook.
.claude/skills/README.md says how it differs and how to update it. -->

Follow [Stories](../../../docs/engineering/stories.md) for where a story lives and what it may do: [Where a story lives](../../../docs/engineering/stories.md#where-a-story-lives) and [Writing one](../../../docs/engineering/stories.md#writing-one). This skill adds only how Storybook 11 spells it.

## Before you write

- **Storybook is installed already.** Never install, upgrade or add a Storybook package or addon, even when asked to set Storybook up, as [dependencies](../../../docs/engineering/dependencies.md) says.
- **Start from the component's states, listed as one union** when it was designed, as [Designing a UI](../../../docs/discovery/designing-ui.md#steps) says. Write one story for each case, so the stories and the designed states come from one list.
- **Read the component and its browser test,** to find each variant of a state a person can see. When no union was written, find the states there.
- **Check each state against the [user-experience design principles](../../../docs/user-experience/design-principles.md).**
- **Check it against each topic document the [user-experience index](../../../docs/user-experience/README.md) lists whose "Read when" matches,** such as [Wording](../../../docs/user-experience/wording.md) for its words.

## The file's shape

```tsx
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { SeatCounter } from './SeatCounter';

const meta = {
  component: SeatCounter,
  args: { seats: 4, onChange: fn() },
} satisfies Meta<typeof SeatCounter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No seats chosen yet. */
export const NoSeats: Story = { args: { seats: 0 } };
```

- **Import `Meta` and `StoryObj` from `@storybook/nextjs-vite`,** and `fn` and `expect` from `storybook/test`.
- **Write the meta with `satisfies Meta<typeof Component>`,** and type each story `StoryObj<typeof meta>`, so each story's `args` are checked against the component's props.
- **Put shared `args` on the meta,** and give each story only what differs.
- **Export a story under a global's name, such as `Error`, as `ErrorState`** with `name: 'Error'`.
- **Use `render` only when the component needs a wrapper,** such as a context provider or the text it sits beside.
- **Never use `sb.mock`.** Pass a fake instead, as [Writing one](../../../docs/engineering/stories.md#writing-one) says.

## `play` functions

- **Take `canvas`, `userEvent` and `args` from the play's arguments:** `play: async ({ canvas, userEvent, args }) => { ... }`. Don't wrap `canvas` in `within()`.
- **`await` every `expect`,** since Storybook records each step in the Interactions panel.
- **Assert a callback with `args.onX`,** such as `await expect(args.onChange).toHaveBeenCalledWith(15)`.
- **Pass `userEvent.click` no options.** To check a disabled element, assert `toBeDisabled()` instead of clicking it.

## When you're done

Run `/test-stories`, then the [definition of done](../../../AGENTS.md#definition-of-done).
