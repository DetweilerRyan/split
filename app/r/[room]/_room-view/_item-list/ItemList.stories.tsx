import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { computeReceiptMath } from '@/domain/receipt/math';
import { type StoredItem, participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';

import { fakePageHide } from '../pageHide.testing';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { ItemList } from './ItemList';

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);
const jo = participantNamed('Jo', 2);

/** The list's props for a euro receipt holding `items`, which Ryan, Sam and Jo split. */
function listFor(items: readonly StoredItem[]) {
  const room = roomSnapshotOf({
    meta: { currency: 'EUR' },
    participants: [ryan, sam, jo],
    items,
  });
  return {
    items: room.items,
    participants: room.participants,
    currency: room.currency,
    total: computeReceiptMath(room).itemsSubtotal,
  };
}

const dinner: readonly StoredItem[] = [
  { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [ryan] },
  { name: 'Tiramisu', eur: 7.5, claimedBy: [ryan, sam] },
  // €10 doesn't split three ways evenly, so the row lists each share.
  { name: 'Vino della casa', en: 'House wine, half litre', eur: 10, claimedBy: [ryan, sam, jo] },
  { name: 'Espresso', eur: 2.8, claimedBy: [] },
];

// The editing fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: ItemList,
  decorators: [
    (Story) => (
      <PageHide>
        <ViewerLocale>
          <Story />
        </ViewerLocale>
      </PageHide>
    ),
  ],
  args: {
    ...listFor(dinner),
    activeId: ryan.id,
    editing: false,
    filter: 'all',
    onClaim: fn(),
    onClaimAll: fn(),
    onUpdate: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof ItemList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Claiming: one item each, one shared evenly, one shared unevenly, and one unclaimed. */
export const Claiming: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Unclaimed')).toBeVisible();
    // Only the wine is everyone's, so only its All shows as pressed.
    await expect(canvas.getAllByRole('button', { name: 'All', pressed: true })).toHaveLength(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Espresso' }));
    await expect(args.onClaim).toHaveBeenCalledWith('item-3', ryan.id);
  },
};

/** Editing: each item's fields, and its delete button. */
export const Editing: Story = {
  args: { editing: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Delete Margherita' })).toBeVisible();
  },
};

/**
 * Long names, which wrap, and a price a peer stored that doesn't read as an amount, which wraps
 * between its words.
 */
export const LongTextAndUnreadablePrice: Story = {
  args: listFor([
    {
      name: 'Spaghettoni alla chitarra con vongole veraci, bottarga di muggine e pangrattato al limone',
      en: 'Thick spaghetti with clams, cured mullet roe and lemon breadcrumbs',
      eur: 24,
      claimedBy: [ryan],
    },
    { name: 'Coperto', en: 'Cover charge', eur: 'two euros fifty per person', claimedBy: [] },
  ]),
};

/** The same on a 320px phone. */
export const LongTextAndUnreadablePriceSmallPhone: Story = {
  ...LongTextAndUnreadablePrice,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/** The same price that doesn't read, while editing: the field is blank, with a note. */
export const EditingUnreadablePrice: Story = {
  args: {
    ...listFor([{ name: 'Coperto', eur: 'two euros fifty', claimedBy: [] }]),
    editing: true,
  },
};

/** The "mine" filter before the person has claimed anything. */
export const NothingMatches: Story = {
  args: { filter: 'mine', activeId: jo.id, ...listFor(dinner.slice(0, 2)) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No items match this filter.')).toBeVisible();
  },
};

/** A receipt with no items yet. */
export const Empty: Story = {
  args: listFor([]),
};
