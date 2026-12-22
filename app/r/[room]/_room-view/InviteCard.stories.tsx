import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';

import { whenTakesTaps } from '@/components/ui/tapGuard';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { InviteCard } from './InviteCard';

const meta = {
  component: InviteCard,
  args: {
    url: linkHrefSchema.parse('https://split.example/r/trattoria-luigi-7f3k'),
    onShare: fn(),
    shortLinkKeeps: 8,
  },
} satisfies Meta<typeof InviteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The card's name, as one button: its words. */
const card =
  'Splitting with the table? Tap for a bigger code to scan, or the link to send. split.example/r/trattori…';

/** The slim row's name, once the card is hidden: its words. */
const rowName = 'Invite the table Show QR';

/**
 * The card: one button that opens the share dialog, with the code bigger and the link to send,
 * and a × beside it to hide it.
 */
export const Card: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('button', { name: card })).toBeVisible();
    await userEvent.click(canvas.getByText('split.example/r/trattori…'));
    await expect(args.onShare).toHaveBeenCalledOnce();
    await expect(canvas.getByRole('button', { name: 'Hide invite' })).toBeVisible();
  },
};

/** The card with keyboard focus, showing its ring. */
export const Focused: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: card })).toHaveFocus();
  },
};

/** The card on a 320px phone. */
export const CardSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/**
 * Hiding the card with its ×, which doesn't share, and showing it again from the row, which only
 * your tap does. Focus follows: to the row once hidden, and back to the × once shown.
 */
export const HideAndShow: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('button', { name: card })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Hide invite' }));
    const row = canvas.getByRole('button', { name: rowName });
    await expect(row).toHaveFocus();
    await waitFor(() => expect(canvas.getByText('Invite the table')).toBeVisible());
    await expect(canvas.queryByRole('button', { name: card })).toBeNull();
    // The row has just appeared, so it takes a tap once it has settled.
    await whenTakesTaps(row);
    await userEvent.click(row);
    await expect(canvas.getByRole('button', { name: 'Hide invite' })).toHaveFocus();
    await waitFor(() => expect(canvas.getByRole('button', { name: card })).toBeVisible());
    await expect(args.onShare).not.toHaveBeenCalled();
  },
};

/** Hidden with its ×: the slim row that opens the card again. */
export const Hidden: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Hide invite' }));
    await waitFor(() => expect(canvas.getByRole('button', { name: rowName })).toBeVisible());
  },
};

/** Hidden, on a 320px phone. */
export const HiddenSmallPhone: Story = {
  ...Hidden,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
