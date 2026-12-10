import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';
import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';
import { theTable } from '@/sync/whoIsHere.testing';
import { InviteCard } from './InviteCard';

const justYou: WhoIsHere = { status: 'online', here: [] };
const withBea: WhoIsHere = { status: 'online', here: theTable.slice(0, 1) };

const meta = {
  component: InviteCard,
  args: {
    whoIsHere: justYou,
    url: 'https://split.example/r/trattoria-luigi-7f3k',
    onShare: fn(),
  },
} satisfies Meta<typeof InviteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Just you in the room: the code to scan, and the link to send. */
export const JustYou: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('img', { name: 'QR code for the room link' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Share link' }));
    await expect(args.onShare).toHaveBeenCalledOnce();
  },
};

/** Just you, on a 320px phone. */
export const JustYouSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/** Others are here: the card has folded to one slim row that opens the share dialog. */
export const OthersHere: Story = {
  args: { whoIsHere: withBea },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByRole('img', { name: 'QR code for the room link' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Invite more of the table Show QR' }));
    await expect(args.onShare).toHaveBeenCalledOnce();
  },
};

/** What the card's button does in the folding story, which only records it. */
const share = fn();

/** The card, with a button under it that brings someone in or sends them away, to watch it fold. */
function Folding() {
  const [alone, setAlone] = useState(true);
  const whoIsHere = alone ? justYou : withBea;
  return (
    <div className="flex flex-col gap-4">
      <InviteCard
        whoIsHere={whoIsHere}
        url="https://split.example/r/trattoria-luigi-7f3k"
        onShare={share}
      />
      <button
        type="button"
        className="self-start rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
        onClick={() => setAlone(!alone)}
      >
        {alone ? 'Someone joins' : 'They leave'}
      </button>
    </div>
  );
}

/** While the room opens, before it can tell who's here: the card waits folded. */
export const Opening: Story = { args: { whoIsHere: { status: 'opening' } } };

/** Offline, having been alone: the code still shows, since the link works once you're back. */
export const OfflineAlone: Story = { args: { whoIsHere: { status: 'offline', wereHere: [] } } };

/** The card folding to a row as someone joins, and opening again as they leave. */
export const FoldsAsPeopleJoin: Story = {
  render: () => <Folding />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Someone joins' }));
    await expect(
      await canvas.findByRole('button', { name: 'Invite more of the table Show QR' }),
    ).toBeVisible();
  },
};
