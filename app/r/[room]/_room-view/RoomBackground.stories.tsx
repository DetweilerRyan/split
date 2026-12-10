import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { RoomBar } from './_app-bar/RoomBar';
import { InviteCard } from './InviteCard';
import { fakePageHide } from './pageHide.testing';
import { ReceiptHeading } from './ReceiptHeading';
import { RoomBackground } from './RoomBackground';
import { RoomItems } from './RoomItems';
import { fakeViewerLocale } from './viewerLocale.testing';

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

/** The table's other people, in the order they arrive. */
const table = ['Bea', 'Carlo', 'Dana', 'Eli', 'Fran', 'Gio', 'Hana', 'Ivo', 'Jun'].map(
  (name, index) => ({ id: String(index + 1), name }),
);

/** What the room's parts do when tapped, which the preview only records. */
const actions = { onIdentity: fn(), onEdit: fn(), onShare: fn(), onDetails: fn() };

type RoomTopProps = {
  /** How the room is connected as the story opens. */
  readonly status: RoomSnapshot['connection']['status'];
  /** How many others are here as the story opens. */
  readonly othersHere: number;
};

/**
 * The top of the room as #316 lays it out: the sticky bar, then on the page's background the
 * heading, the invite card and the items. Buttons at the foot bring people in and take the room
 * offline and back, to watch the texture, the faces and the card change.
 */
function RoomTop({ status: initialStatus, othersHere }: RoomTopProps) {
  const [store] = useState(() => storeHolding(dinner));
  const snapshot = store.getSnapshot();
  const [status, setStatus] = useState(initialStatus);
  const [count, setCount] = useState(othersHere);
  const connection = { status };
  const control =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm';
  return (
    <div className="min-h-screen pb-24">
      <RoomBar
        className="sticky top-0 z-20"
        you={alexandria}
        others={table.slice(0, count)}
        connection={connection}
        editing={false}
        {...actions}
      />
      <RoomBackground connection={connection} className="min-h-screen pb-4">
        <ReceiptHeading
          title={snapshot.title}
          mealType={snapshot.mealType}
          purchasedAt={snapshot.purchasedAt}
          address={snapshot.address}
          onDetails={actions.onDetails}
        />
        <div className="page-column mb-2">
          <InviteCard
            alone={count === 0}
            url="https://split.example/r/trattoria-luigi-7f3k"
            onShare={actions.onShare}
          />
        </div>
        <main className="page-column">
          <RoomItems store={store} you={alexandria} mode={{ kind: 'claiming' }} />
        </main>
      </RoomBackground>
      <section
        aria-label="Story controls"
        className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap gap-2 border-t border-slate-300 bg-slate-200/95 p-3"
      >
        <button
          type="button"
          className={control}
          onClick={() => setStatus(status === 'disconnected' ? 'connected' : 'disconnected')}
        >
          {status === 'disconnected' ? 'Reconnect' : 'Go offline'}
        </button>
        <button
          type="button"
          className={control}
          disabled={count >= table.length}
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
  args: { status: 'connected', othersHere: 2 },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RoomTop>;

export default meta;
type Story = StoryObj<typeof meta>;

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

/** Connected, with three people here: the plain page, and the invite card folded to a row. */
export const Connected: Story = {};

/** Connected, on a 320px phone. */
export const ConnectedSmallPhone: Story = { globals: smallPhone };

/** Just you, on a 320px phone: the invite card shows the code to scan. */
export const JustYouSmallPhone: Story = { args: { othersHere: 0 }, globals: smallPhone };

/** Offline: the dotted page, the badge on Share, dimmed faces and the message under the bar. */
export const Offline: Story = {
  args: { status: 'disconnected' },
  globals: smallPhone,
};

/**
 * Going offline and reconnecting, with the button at the foot: the texture, badge and message fade
 * in together as the faces dim, and all of it reverses on reconnecting.
 */
export const GoOfflineAndReconnect: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Go offline' }));
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'Offline. Your changes will sync when you reconnect.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Reconnect' }));
    await expect(
      canvas.getByRole('button', { name: 'Share. Connected, 3 people here' }),
    ).toBeVisible();
  },
};

/** Reconnecting after a drop: the faces' ring turns amber, and the page stays plain. */
export const Reconnecting: Story = { args: { status: 'reconnecting' } };
