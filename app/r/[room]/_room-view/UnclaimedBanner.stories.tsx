import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';
import { computeReceiptMath } from '@/domain/receipt/math';
import { type StoredItem, participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';
import { UnclaimedBanner } from './UnclaimedBanner';
import { fakeViewerLocale } from './viewerLocale.testing';

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);

/**
 * The banner's props for a euro receipt holding `items`, which Ryan and Sam split, with a card tip
 * of `tip` euros.
 */
function bannerFor(items: readonly StoredItem[], tip = 0) {
  const room = roomSnapshotOf({
    meta: { currency: 'EUR', cardTipEur: tip },
    participants: [ryan, sam],
    items,
  });
  return {
    items: room.items,
    participants: room.participants,
    currency: room.currency,
    unassignedTip: computeReceiptMath(room).unassignedTip,
  };
}

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: UnclaimedBanner,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: {
    ...bannerFor([
      { name: 'Margherita', eur: 12, claimedBy: [ryan] },
      { name: 'Tiramisu', eur: 7.5, claimedBy: [] },
      { name: 'Espresso', eur: 2.8, claimedBy: [] },
    ]),
    filter: 'all',
    onFilter: fn(),
  },
} satisfies Meta<typeof UnclaimedBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Some items claimed: the bar fills, and the chip says how much money is left. The chosen filter
 * shows as pressed.
 */
export const PartlyClaimed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('€10.30 unclaimed')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'all', pressed: true })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'unclaimed' }));
    await expect(args.onFilter).toHaveBeenCalledWith('unclaimed');
  },
};

/** Every item claimed. */
export const AllClaimed: Story = {
  args: {
    ...bannerFor([
      { name: 'Margherita', eur: 12, claimedBy: [ryan] },
      { name: 'Tiramisu', eur: 7.5, claimedBy: [sam] },
    ]),
    filter: 'mine',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('All claimed')).toBeVisible();
  },
};

/** Only items that cost nothing are left, so the chip counts them instead of money. */
export const OnlyFreeItemsLeft: Story = {
  args: bannerFor([
    { name: 'Margherita', eur: 12, claimedBy: [ryan] },
    { name: 'Bread', eur: 0, claimedBy: [] },
    { name: 'Tap water', eur: 0, claimedBy: [] },
  ]),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('2 items unclaimed')).toBeVisible();
  },
};

/** A tip, but no items yet: no one is charged the tip, so the chip shows it as unclaimed. */
export const UnassignedTip: Story = {
  args: bannerFor([], 5),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('€5.00 tip unclaimed')).toBeVisible();
  },
};

/** A receipt with no items: nothing to claim, so only the filters show. */
export const Empty: Story = {
  args: { ...bannerFor([]), filter: 'unclaimed' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('progressbar')).toBeNull();
  },
};
