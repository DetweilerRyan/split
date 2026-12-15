import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { UnreadableNote } from './UnreadableNote';

const meta = {
  component: UnreadableNote,
  args: { what: 'website' },
  // The note follows a value shown as written, so each story shows one before it.
  render: (args) => (
    <p className="text-sm text-slate-900">
      see the menu
      <UnreadableNote {...args} />
    </p>
  ),
} satisfies Meta<typeof UnreadableNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** After a website that didn't decode. */
export const Website: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Can't read this website")).toBeVisible();
  },
};

/** After a long value, as in a narrow row, where the two wrap. */
export const AfterLongText: Story = {
  args: { what: 'phone number' },
  render: (args) => (
    <p className="w-48 text-sm text-slate-900">
      ask for Enzo or his brother at the bar after nine
      <UnreadableNote {...args} />
    </p>
  ),
};
