import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn, waitFor } from 'storybook/test';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { theTable, useSimulatedTable } from '@/sync/whoIsHere.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { RoomBar } from './_app-bar/RoomBar';
import { InviteCard } from './InviteCard';
import { fakePageHide } from './pageHide.testing';
import { ReceiptHeading } from './ReceiptHeading';
import { RoomBackground } from './RoomBackground';
import { RoomItems } from './RoomItems';
import { fakeViewerLocale } from './viewerLocale.testing';

const inviteLink = linkHrefSchema.parse('https://split.example/r/trattoria-luigi-7f3k');

const alexandria = participantNamed('Alexandria', 0);
const bea = participantNamed('Bea', 1);
const carlo = participantNamed('Carlo', 2);

/** The dinner the room holds, as peers store it. */
const dinner = {
  meta: {
    title: 'Trattoria Luigi del Porto Vecchio',
    mealType: 'Late dinner',
    purchasedAt: '2026-03-06T21:45',
    address: '12 Harbour Street, Porto Vecchio',
    currency: 'EUR',
  },
  participants: [alexandria, bea, carlo],
  items: [
    { name: 'Bruschetta al pomodoro', eur: 9, claimedBy: [alexandria] },
    { name: 'Margherita', eur: 14, claimedBy: [bea] },
    { name: 'Tagliatelle al ragù', eur: 18.5, claimedBy: [] },
    { name: 'Spaghetti alle vongole', eur: 21, claimedBy: [carlo] },
    { name: 'Insalata mista', eur: 8, claimedBy: [] },
    { name: 'Tiramisù', eur: 9.5, claimedBy: [] },
  ],
};

/** What the room's parts do when tapped, which the preview only records. */
const actions = { onIdentity: fn(), onTipAndRate: fn(), onShare: fn(), onDetails: fn() };

type RoomTopProps = {
  /** Who's in the room as the story opens. */
  readonly start: WhoIsHereLetIn;
};

/**
 * The top of the room as #316 lays it out: the sticky bar, then on the page's background the
 * heading, the invite card and the items. Buttons at the foot bring people in and take the room
 * offline and back, to watch the texture, the faces and the card change. Nobody can join or leave
 * while offline; while you're away, the first to arrive leaves and someone new sits down, which
 * reconnecting catches up. Time stands still for the status a screen reader hears, so it stays as
 * the story opened.
 */
function RoomTop({ start }: RoomTopProps) {
  const [store] = useState(() => storeHolding(dinner));
  const [scheduler] = useState(fakeScheduler);
  const snapshot = store.getSnapshot();
  const table = useSimulatedTable(start);
  const { whoIsHere } = table;
  const control =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm disabled:opacity-50';
  return (
    <div className="min-h-screen pb-24">
      <RoomBar
        className="sticky top-0 z-20"
        you={alexandria}
        whoIsHere={whoIsHere}
        tipAndRateOpen={false}
        {...actions}
        scheduler={scheduler}
        statusSettlesMs={2000}
      />
      <RoomBackground whoIsHere={whoIsHere} className="min-h-screen pb-4">
        <ReceiptHeading
          title={snapshot.title}
          mealType={snapshot.mealType}
          purchasedAt={snapshot.purchasedAt}
          address={snapshot.address}
          onDetails={actions.onDetails}
        />
        <div className="page-column mb-2">
          <InviteCard url={inviteLink} onShare={actions.onShare} shortLinkKeeps={8} />
        </div>
        <main className="page-column">
          <RoomItems store={store} you={alexandria} panel={null} />
        </main>
      </RoomBackground>
      <section
        aria-label="Story controls"
        className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap gap-2 border-t border-slate-300 bg-slate-200/95 p-3"
      >
        <button
          type="button"
          className={control}
          onClick={table.offline ? table.reconnect : table.goOffline}
        >
          {table.offline ? 'Reconnect' : 'Go offline'}
        </button>
        <button type="button" className={control} disabled={!table.canJoin} onClick={table.join}>
          Someone joins
        </button>
        <button
          type="button"
          className={control}
          disabled={!table.canLeave}
          onClick={table.leaveLast}
        >
          Someone leaves
        </button>
      </section>
    </div>
  );
}

// The items keep what's typed when the page hides, and write amounts in the viewer's locale, which
// the room's root provides. The story provides fakes in their place: en-US and UTC.
const { wrapper: PageHide } = fakePageHide();
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: RoomTop,
  decorators: [
    (Story) => (
      <PageHide>
        <ViewerLocale>
          <Story />
        </ViewerLocale>
      </PageHide>
    ),
  ],
  args: { start: { status: 'online', here: theTable.slice(0, 2) } },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RoomTop>;

export default meta;
type Story = StoryObj<typeof meta>;

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

/** Connected, with three people here: the plain page, under it the invite card. */
export const Connected: Story = {};

/** Connected, on a 320px phone. */
export const ConnectedSmallPhone: Story = { globals: smallPhone };

/** Just you, on a 320px phone: the same invite card as when others are here. */
export const JustYouSmallPhone: Story = {
  args: { start: { status: 'online', here: [] } },
  globals: smallPhone,
};

/**
 * Offline: the dotted page, the faces of who were here frozen and dimmed, the badge on Share, and
 * the message under the bar. Nobody can join or leave until you reconnect.
 */
export const Offline: Story = {
  args: { start: { status: 'offline', wereHere: theTable.slice(0, 2) } },
  globals: smallPhone,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Offline. 3 people were here. Your changes will sync when you reconnect.',
    );
    await expect(canvas.getByRole('button', { name: 'Someone joins' })).toBeDisabled();
  },
};

/**
 * Going offline and reconnecting, with the button at the foot: the texture, badge and message fade
 * in together as the faces dim and freeze, and all of it reverses on reconnecting. While you were
 * away, Bea left and Dana sat down, so the faces catch up as you come back.
 */
export const GoOfflineAndReconnect: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Go offline' }));
    await waitFor(() => expect(canvas.getByTestId('offline-strip')).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() =>
      expect(
        canvas.getAllByTestId('share-circle').map((circle) => circle.dataset.label),
      ).toStrictEqual(['C', 'D']),
    );
  },
};

/** Reconnecting after a drop: the faces' ring turns amber, and the page stays plain. */
export const Reconnecting: Story = {
  args: { start: { status: 'reconnecting', here: theTable.slice(0, 2) } },
};

/** Opening the room, before it can tell who's here: Share shows no faces yet. */
export const Opening: Story = { args: { start: { status: 'opening' } } };

/**
 * People join, and the invite card and the list under it stay where they are: only your own tap on
 * the card's × changes its size.
 */
export const PeopleJoinWithoutMovingTheCard: Story = {
  args: { start: { status: 'online', here: [] } },
  play: async ({ canvas, userEvent }) => {
    const card = canvas.getByRole('region', { name: 'Invite the table' });
    const before = card.getBoundingClientRect();
    const join = canvas.getByRole('button', { name: 'Someone joins' });
    await userEvent.click(join);
    await userEvent.click(join);
    await userEvent.click(join);
    await waitFor(() =>
      expect(
        canvas.getAllByTestId('share-circle').map((circle) => circle.dataset.label),
      ).toStrictEqual(['B', 'C', 'D']),
    );
    const after = card.getBoundingClientRect();
    await expect({ top: after.top, height: after.height }).toStrictEqual({
      top: before.top,
      height: before.height,
    });
  },
};
