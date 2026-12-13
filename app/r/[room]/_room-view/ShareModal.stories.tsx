import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';
import { ShareModal } from './ShareModal';

const meta = {
  component: ShareModal,
  args: {
    url: 'https://split.example/r/split-enzo',
    open: true,
    onClose: fn(),
    onGone: fn(),
    onCopy: fn(),
  },
} satisfies Meta<typeof ShareModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A room's link, as a QR code and as text to copy. */
export const RoomLink: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Copy link' }));
    await expect(args.onCopy).toHaveBeenCalledOnce();
  },
};

/** A long link, such as a room named by a UUID, which makes a denser code. */
export const LongLink: Story = {
  args: {
    url: 'https://split-git-feature-branch-preview.example/r/3f2b8c1e-9d4a-4f6b-8e2a-7c5d1b0a9e3f',
  },
};
