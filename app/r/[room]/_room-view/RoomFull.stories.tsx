import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { RoomFull } from './RoomFull';

const meta = {
  component: RoomFull,
  // Placed as the room places it.
  args: { config: { mostPhones: 10 }, className: 'mx-auto max-w-xl' },
  // It fills the page in place of the room, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RoomFull>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A phone the full room turned away. */
export const Full: Story = {};

/** The same, on a small phone, where the message wraps. */
export const FullSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
