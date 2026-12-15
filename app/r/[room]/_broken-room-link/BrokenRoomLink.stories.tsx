import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { BrokenRoomLink } from './BrokenRoomLink';

const meta = {
  component: BrokenRoomLink,
  // It fills the page in place of the room, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof BrokenRoomLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A room link that was mistyped, cut short, or made in a form the app no longer opens. */
export const Broken: Story = {};

/** The same, on a small phone, where the message wraps. */
export const BrokenSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
