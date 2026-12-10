import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { InviteCard } from './InviteCard';

const meta = {
  component: InviteCard,
  args: {
    url: 'https://split.example/r/trattoria-luigi-7f3k',
    onShare: fn(),
  },
} satisfies Meta<typeof InviteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The card: the code to scan, the link to send, and a × to hide it. */
export const Card: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('img', { name: 'QR code for the room link' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Hide invite' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Share link' }));
    await expect(args.onShare).toHaveBeenCalledOnce();
  },
};

/** The card on a 320px phone. */
export const CardSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/**
 * Hiding the card with its × and showing it again from the row, which only your tap does. Focus
 * follows: to the row once hidden, and back to the × once shown.
 */
export const HideAndShow: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Hide invite' }));
    const row = canvas.getByRole('button', { name: 'Show the invite' });
    await expect(row).toHaveFocus();
    await waitFor(() => expect(canvas.getByText('Invite the table')).toBeVisible());
    await expect(canvas.queryByRole('img', { name: 'QR code for the room link' })).toBeNull();
    await userEvent.click(row);
    await expect(canvas.getByRole('button', { name: 'Hide invite' })).toHaveFocus();
    await expect(
      await canvas.findByRole('img', { name: 'QR code for the room link' }),
    ).toBeVisible();
    await expect(args.onShare).not.toHaveBeenCalled();
  },
};
