import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { useSheetCaller } from '@/components/ui/Sheet.testing';
import { whenTakesTaps } from '@/components/ui/tapGuard';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { ShareModal } from './ShareModal';

const meta = {
  component: ShareModal,
  // The story holds the sheet as its caller must, so its close, Escape and swipe work: it leaves,
  // then it's gone. `open` below is only where it starts.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return (
      <ShareModal {...args} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />
    );
  },
  args: {
    url: linkHrefSchema.parse('https://split.example/r/XhoMLXs_ShmMbgAAAAAAAgS'),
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
    const copy = canvas.getByRole('button', { name: 'Copy link' });
    // The sheet is still rising, and a control that moves takes a tap only once it's been still.
    await whenTakesTaps(copy);
    await userEvent.click(copy);
    await expect(args.onCopy).toHaveBeenCalledOnce();
  },
};

/** A long link, such as a preview's, which makes a denser code. */
export const LongLink: Story = {
  args: {
    url: linkHrefSchema.parse(
      'https://split-git-feature-branch-preview.example/r/PyuMHp1KT2uOKnxdGwqePwY',
    ),
  },
};
