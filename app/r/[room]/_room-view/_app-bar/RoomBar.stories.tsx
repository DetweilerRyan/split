import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn, waitFor } from 'storybook/test';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { RoomBar } from './RoomBar';

/** The table's other people, in the order they arrive. */
const table = [
  'Bea',
  'Carlo',
  'Dana',
  'Eli',
  'Fran',
  'Gio',
  'Hana',
  'Ivo',
  'Jun',
  'Kai',
  'Lia',
].map((name, index) => ({ id: String(index + 1), name }));

/** The first `count` of the table's other people. */
function others(count: number) {
  return table.slice(0, count);
}

const meta = {
  component: RoomBar,
  args: {
    you: participantNamed('Alexandria', 0),
    others: others(2),
    connection: { status: 'connected' },
    editing: false,
    onIdentity: fn(),
    onEdit: fn(),
    onShare: fn(),
    onDetails: fn(),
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

/** Just you: Share says "Invite" in place of faces. */
export const JustYou: Story = {
  args: { others: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Share. Invite the table. Connected, only you here' }),
    ).toBeVisible();
  },
};

/** Ten people here: three faces, then +6 for the rest of the others. */
export const TenPeople: Story = {
  args: { others: others(9) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Share. Connected, 10 people here' }),
    ).toBeVisible();
    await expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+6');
  },
};

/** Ten people here, on a 320px phone. */
export const TenPeopleSmallPhone: Story = { ...TenPeople, globals: smallPhone };

/** The ⋮ menu open, listing every action. */
export const MenuOpen: Story = {
  globals: smallPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }));
    await expect(canvas.getByRole('menuitem', { name: 'Edit receipt' })).toHaveFocus();
    await expect(
      canvas.getByRole('menuitem', { name: 'Change who you are You’re Alexandria' }),
    ).toBeVisible();
  },
};

/** Editing the receipt: a dark Done button sits in the bar. */
export const Editing: Story = {
  args: { editing: true },
  globals: smallPhone,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Done editing receipt' }));
    await expect(args.onEdit).toHaveBeenCalledOnce();
  },
};

/** The room is offline: a badge on Share, the faces dimmed, and a message under the bar. */
export const Offline: Story = {
  args: { connection: { status: 'disconnected' } },
  globals: smallPhone,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Offline. Your changes will sync when you reconnect.',
    );
  },
};

/** Reconnecting: the faces' ring turns amber, with no offline message. */
export const Reconnecting: Story = {
  args: { connection: { status: 'reconnecting' } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Share. Reconnecting, 3 people here' }),
    ).toBeVisible();
  },
};

/** Before the person has said who they are, on a 320px phone, while offline. */
export const NotChosen: Story = {
  args: { you: null, connection: { status: 'disconnected' } },
  globals: smallPhone,
};

/** A long name, which truncates in its chip, while editing with ten people here, on a 320px phone. */
export const LongNameSmallPhone: Story = {
  args: {
    you: participantNamed('Maximiliana Konstantinopoulou', 1),
    editing: true,
    others: others(9),
  },
  globals: smallPhone,
};

/** What the bar does when tapped, which the people story only records. */
const barActions = { onIdentity: fn(), onEdit: fn(), onShare: fn(), onDetails: fn() };

/**
 * The bar with buttons, under it, that bring people in, send them away and take the room offline,
 * so the faces' animations can be watched.
 */
function PeopleComeAndGo() {
  const [count, setCount] = useState(2);
  const [arrived, setArrived] = useState(0);
  const [status, setStatus] = useState<RoomSnapshot['connection']['status']>('connected');
  // The others here are a window on the table: `arrived` have left from the front, `count` remain.
  const here = table.slice(arrived, arrived + count);
  const control =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700';
  return (
    <>
      <RoomBar
        you={participantNamed('Alexandria', 0)}
        others={here}
        connection={{ status }}
        editing={false}
        {...barActions}
      />
      <section aria-label="Story controls" className="flex flex-wrap gap-2 p-4">
        <button
          type="button"
          className={control}
          disabled={arrived + count >= table.length}
          onClick={() => setCount(count + 1)}
        >
          Someone joins
        </button>
        <button
          type="button"
          className={control}
          disabled={count === 0}
          onClick={() => setCount(count - 1)}
        >
          The last to come leaves
        </button>
        <button
          type="button"
          className={control}
          disabled={count === 0}
          onClick={() => {
            setArrived(arrived + 1);
            setCount(count - 1);
          }}
        >
          The first to come leaves
        </button>
        <button
          type="button"
          className={control}
          onClick={() => setStatus(status === 'disconnected' ? 'connected' : 'disconnected')}
        >
          {status === 'disconnected' ? 'Reconnect' : 'Go offline'}
        </button>
      </section>
    </>
  );
}

/** People join and leave, and the room goes offline and back, with the buttons under the bar. */
export const PeopleJoinAndLeave: Story = {
  render: () => <PeopleComeAndGo />,
  play: async ({ canvas, userEvent }) => {
    const join = canvas.getByRole('button', { name: 'Someone joins' });
    await userEvent.click(join);
    await userEvent.click(join);
    await expect(
      canvas.getByRole('button', { name: 'Share. Connected, 5 people here' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(canvas.getAllByTestId('share-circle').at(-1)).toHaveAttribute('data-label', '+1'),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'The first to come leaves' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Go offline' }));
    await expect(
      canvas.getByRole('button', {
        name: 'Share. Offline, changes will sync later, 4 people here',
      }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Reconnect' }));
    await expect(
      canvas.getByRole('button', { name: 'Share. Connected, 4 people here' }),
    ).toBeVisible();
  },
};
