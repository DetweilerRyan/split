import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn, waitFor, within } from 'storybook/test';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { theTable, useSimulatedTable } from '@/sync/whoIsHere.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { RoomBar } from './RoomBar';

/** How long the room's status must stay the same before it's announced, as the stories set it. */
const STATUS_SETTLES_MS = 2000;

/** Online, with the first `count` of the table here, then guests once the table is full. */
function online(count: number): WhoIsHereLetIn {
  const guests = Array.from({ length: Math.max(0, count - theTable.length) }, (_, index) => ({
    id: `guest-${index + 1}`,
    name: `Guest ${index + 1}`,
  }));
  return { status: 'online', here: [...theTable.slice(0, count), ...guests] };
}

const meta = {
  component: RoomBar,
  args: {
    you: participantNamed('Alexandria', 0),
    whoIsHere: online(2),
    tipAndRateOpen: false,
    onIdentity: fn(),
    onTipAndRate: fn(),
    onShare: fn(),
    onDetails: fn(),
    // It stands still, so each story's status is the one it opens with.
    scheduler: fakeScheduler(),
    statusSettlesMs: STATUS_SETTLES_MS,
  },
  // The bar spans the page, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RoomBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

/** Three people here: you, and two others' faces in Share. */
export const ThreePeople: Story = {};

/** Three people here, on a 320px phone. */
export const ThreePeopleSmallPhone: Story = { globals: smallPhone };

/** Just you: Share shows its word, "Share", in place of faces. */
export const JustYou: Story = {
  args: { whoIsHere: online(0) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Only you here');
  },
};

/** Ten people here: three faces, then +6 for the rest of the others. */
export const TenPeople: Story = {
  args: { whoIsHere: online(9) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('10 people here');
    await expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+6');
  },
};

/** Ten people here, on a 320px phone. */
export const TenPeopleSmallPhone: Story = { ...TenPeople, globals: smallPhone };

/** Twenty people here: three faces, then +16. */
export const TwentyPeople: Story = {
  args: { whoIsHere: online(19) },
  globals: smallPhone,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('20 people here');
    await expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+16');
  },
};

/** A hundred people here, on a 320px phone: three faces, then +96, and the bar still fits. */
export const HundredPeopleSmallPhone: Story = {
  args: { whoIsHere: online(99) },
  globals: smallPhone,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('100 people here');
    await expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+96');
  },
};

/** The ⋮ menu open, listing every action. */
export const MenuOpen: Story = {
  globals: smallPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }));
    await expect(canvas.getByRole('menuitem', { name: 'Tip and exchange rate' })).toHaveFocus();
    await expect(
      canvas.getByRole('menuitem', { name: 'Change who you are You’re Alexandria' }),
    ).toBeVisible();
  },
};

/** The tip and rate panel is open: a dark Done button sits in the bar. */
export const TipAndRateOpen: Story = {
  args: { tipAndRateOpen: true },
  globals: smallPhone,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Done with tip and exchange rate' }));
    await expect(args.onTipAndRate).toHaveBeenCalledOnce();
  },
};

/**
 * The room is offline: the faces of who were here when it went offline, frozen and dimmed, a badge
 * on Share, and a message under the bar.
 */
export const Offline: Story = {
  args: { whoIsHere: { status: 'offline', wereHere: theTable.slice(0, 4) } },
  globals: smallPhone,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Offline. 5 people were here. Your changes will sync when you reconnect.',
    );
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
  },
};

/**
 * Opening the room, before it can tell who's here: Share shows neither faces nor its word, and the
 * status says nothing yet.
 */
export const Opening: Story = {
  args: { whoIsHere: { status: 'opening' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
};

/**
 * Reconnecting: the faces freeze and dim, ringed in amber, with a badge whose icon says it's
 * reconnecting, and no offline message.
 */
export const Reconnecting: Story = {
  args: { whoIsHere: { status: 'reconnecting', here: theTable.slice(0, 2) } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Reconnecting. 3 people were here.');
  },
};

/** A long name, which truncates in its chip beside Done, with ten people here, on a 320px phone. */
export const LongNameSmallPhone: Story = {
  args: {
    you: participantNamed('Maximiliana Konstantinopoulou', 1),
    tipAndRateOpen: true,
    whoIsHere: online(9),
  },
  globals: smallPhone,
};

/**
 * A long name shown with a number: the name truncates in its chip, and the number stays whole
 * beside it, on a 320px phone. A screen reader still hears the whole name and number.
 */
export const LongNameWithANumberSmallPhone: Story = {
  args: {
    you: participantNamed('Maximiliana Konstantinopoulou', 1, 2),
    tipAndRateOpen: true,
    whoIsHere: online(9),
  },
  globals: smallPhone,
  play: async ({ canvas }) => {
    const chip = canvas.getByRole('button', { name: 'Maximiliana Konstantinopoulou 2' });
    await expect(chip).toBeVisible();
    const number = within(chip).getByText('2');
    await expect(number.getBoundingClientRect().right).toBeLessThanOrEqual(
      chip.getBoundingClientRect().right,
    );
  },
};

/** What the bar does when tapped, which the people story only records. */
const barActions = { onIdentity: fn(), onTipAndRate: fn(), onShare: fn(), onDetails: fn() };

/**
 * The bar with buttons, under it, that bring people in, send them away, and take the room offline
 * and back, so the faces' animations can be watched. Nobody can join or leave while offline; while
 * you're away, the first to arrive leaves and someone new sits down, which reconnecting catches up.
 * Time stands still for the status a screen reader hears, until a button lets it settle.
 */
function PeopleComeAndGo() {
  const table = useSimulatedTable(online(2));
  const [scheduler] = useState(fakeScheduler);
  const control =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-50';
  return (
    <>
      <RoomBar
        you={participantNamed('Alexandria', 0)}
        whoIsHere={table.whoIsHere}
        tipAndRateOpen={false}
        {...barActions}
        scheduler={scheduler}
        statusSettlesMs={STATUS_SETTLES_MS}
      />
      <section aria-label="Story controls" className="flex flex-wrap gap-2 p-4">
        <button type="button" className={control} disabled={!table.canJoin} onClick={table.join}>
          Someone joins
        </button>
        <button
          type="button"
          className={control}
          disabled={!table.canLeave}
          onClick={table.leaveLast}
        >
          The last to come leaves
        </button>
        <button
          type="button"
          className={control}
          disabled={!table.canLeave}
          onClick={table.leaveFirst}
        >
          The first to come leaves
        </button>
        <button
          type="button"
          className={control}
          onClick={table.offline ? table.reconnect : table.goOffline}
        >
          {table.offline ? 'Reconnect' : 'Go offline'}
        </button>
        <button
          type="button"
          className={control}
          onClick={() => scheduler.advance(STATUS_SETTLES_MS)}
        >
          Let the status settle
        </button>
      </section>
    </>
  );
}

/**
 * People join and leave, and the room goes offline and back, with the buttons under the bar.
 * Offline, the faces freeze; reconnecting, they catch up with who came and went meanwhile.
 */
export const PeopleJoinAndLeave: Story = {
  render: () => <PeopleComeAndGo />,
  play: async ({ canvas, userEvent }) => {
    const join = canvas.getByRole('button', { name: 'Someone joins' });
    const settle = canvas.getByRole('button', { name: 'Let the status settle' });
    const status = canvas.getByRole('status');
    await userEvent.click(join);
    await userEvent.click(join);
    // Two people joined, but the count hasn't settled yet, so it's still what it was.
    await expect(status).toHaveTextContent('3 people here');
    await userEvent.click(settle);
    await waitFor(() => expect(status).toHaveTextContent('5 people here'));
    await waitFor(() =>
      expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+1'),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'The first to come leaves' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Go offline' }));
    await userEvent.click(settle);
    await waitFor(() =>
      expect(status).toHaveTextContent(
        'Offline. 4 people were here. Your changes will sync when you reconnect.',
      ),
    );
    await expect(canvas.getByRole('button', { name: 'Someone joins' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Reconnect' }));
    await userEvent.click(settle);
    // Carlo left and Fran arrived while you were away: Dana, Eli and Fran are here now.
    await waitFor(() => expect(status).toHaveTextContent('4 people here'));
    await waitFor(() =>
      expect(
        canvas.getAllByTestId('share-circle').map((circle) => circle.dataset.label),
      ).toStrictEqual(['D', 'E', 'F']),
    );
  },
};
