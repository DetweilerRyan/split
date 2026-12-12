import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import {
  type StoredItem,
  type StoredRoom,
  participantNamed,
  storeHolding,
} from '@/sync/receiptStore.testing';
import { fakeRateFetcher } from './exchangeRateState.testing';
import { fakePageHide } from './pageHide.testing';
import { ReceiptEditor } from './ReceiptEditor';
import { RoomItems } from './RoomItems';
import { fakeViewerLocale } from './viewerLocale.testing';

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);
const jo = participantNamed('Jo', 2);

/** A euro dinner holding `items`, which Ryan, Sam and Jo split, with a €3 card tip. */
function dinnerOf(items: readonly StoredItem[]): StoredRoom {
  return {
    meta: { title: 'Trattoria Da Enzo', currency: 'EUR', cardTipEur: 3 },
    participants: [ryan, sam, jo],
    items,
  };
}

/** Some of the dinner claimed: one item each, one shared, and two no one has claimed. */
const partlyClaimed = dinnerOf([
  { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [ryan] },
  { name: 'Diavola', en: 'Spicy salami pizza', eur: 13.5, claimedBy: [sam] },
  { name: 'Tiramisu', eur: 7.5, claimedBy: [ryan, jo] },
  { name: 'Vino della casa', en: 'House wine, half litre', eur: 10, claimedBy: [] },
  { name: 'Espresso', eur: 2.8, claimedBy: [] },
]);

type ItemsProps = {
  /** What the room holds, as peers store it. */
  readonly room: StoredRoom;
  /** Who you are, or `null` before you choose. */
  readonly you: Participant | null;
  /** Whether the receipt is being edited, with the editor above the items. */
  readonly editing: boolean;
  /** What the editor tells the person, such as that a rate is unavailable. */
  readonly notify: (message: string) => void;
};

/** 2026-03-07 at 19:45 UTC, the time the editor's clock stands at. */
function now() {
  return 1_772_912_700_000;
}

/** The editor's exchange rates, which never come, as offline: these stories don't convert. */
const noRates = fakeRateFetcher({ cached: null, fresh: null });

/**
 * The items as the room's root binds them, over a store holding `room`, with the editor bound to the
 * same store while editing. Each story starts from a store of its own, so a play starts afresh.
 */
function BoundItems({ room, you, editing, notify }: ItemsProps) {
  const [store] = useState(() => storeHolding(room));
  const [editorDeps] = useState(() => ({ store, rateFetcher: noRates, now }));
  const editor = <ReceiptEditor deps={editorDeps} notify={notify} />;
  return (
    <RoomItems
      store={store}
      you={you}
      mode={editing ? { kind: 'editing', editor } : { kind: 'claiming' }}
    />
  );
}

// The editing fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: BoundItems,
  decorators: [
    (Story) => (
      <PageHide>
        <ViewerLocale>
          <Story />
        </ViewerLocale>
      </PageHide>
    ),
  ],
  args: { room: partlyClaimed, you: sam, editing: false, notify: fn() },
} satisfies Meta<typeof BoundItems>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Some items claimed. Tapping an item claims it for you, and the banner counts it. */
export const PartlyClaimed: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText('€12.80 unclaimed')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Espresso' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Espresso' }));
    await expect(await canvas.findByText('€10.00 unclaimed')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Espresso', pressed: true })).toBeVisible();
  },
};

/** Every item claimed. */
export const FullyClaimed: Story = {
  args: {
    room: dinnerOf([
      { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [ryan] },
      { name: 'Diavola', en: 'Spicy salami pizza', eur: 13.5, claimedBy: [sam] },
      { name: 'Tiramisu', eur: 7.5, claimedBy: [ryan, jo] },
      {
        name: 'Vino della casa',
        en: 'House wine, half litre',
        eur: 10,
        claimedBy: [ryan, sam, jo],
      },
      { name: 'Espresso', eur: 2.8, claimedBy: [jo] },
    ]),
  },
};

/** The "mine" filter shows only what you've claimed. */
export const OnlyMine: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'mine' }));
    await expect(canvas.getByRole('button', { name: 'mine', pressed: true })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'all' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(canvas.getByRole('button', { name: /^Diavola/ })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /^Margherita/ })).toBeNull();
  },
};

/** Before you've said who you are: no item is checked as yours. */
export const NotChosen: Story = {
  args: { you: null },
};

/** Editing: the editor above the items, which show their fields. */
export const Editing: Story = {
  args: { editing: true },
};

/** Editing on a 320px phone, where the editor's fields stack. */
export const EditingSmallPhone: Story = {
  ...Editing,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
