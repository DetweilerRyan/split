import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';
import { participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';

import { ReceiptSummary } from './ReceiptSummary';
import { fakeViewerLocale } from './viewerLocale.testing';

const ryan = participantNamed('Ryan', 0);

/** A €137 dinner with a €3 card tip. `meta` adds to or changes its details, by the names the room reads them by. */
function dinnerWith(meta: Readonly<Record<string, unknown>>) {
  return roomSnapshotOf({
    meta: storedDetails({
      title: 'Trattoria Da Enzo',
      currency: 'EUR',
      total: 137,
      cardTipEur: 3,
      ...meta,
    }),
    participants: [ryan],
    items: [
      { name: 'Meal A', eur: 100, claimedBy: [ryan] },
      { name: 'Meal B', eur: 37, claimedBy: [] },
    ],
  });
}

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: ReceiptSummary,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: { snapshot: dinnerWith({}), onCopySummary: fn() },
} satisfies Meta<typeof ReceiptSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** In the receipt's own currency, with items that add up to its printed total. */
export const ReceiptCurrency: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Copy summary' }));
    await expect(args.onCopySummary).toHaveBeenCalledOnce();
  },
};

/** Converted at the rate the bank charge gives. */
export const ConvertedByBankCharge: Story = {
  args: { snapshot: dinnerWith({ displayCurrency: 'USD', bankUsd: 154 }) },
};

/** Converted at a looked-up rate, named with the day it's from. */
export const ConvertedByEstimatedRate: Story = {
  args: {
    snapshot: dinnerWith({ displayCurrency: 'USD', rate: 1.0842, rateDate: '2026-03-06' }),
  },
};

/** The items don't add up to the total printed on the receipt. */
export const TotalMismatch: Story = {
  args: { snapshot: dinnerWith({ total: 150 }) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Items add up to €137.00; receipt total is €150.00.'),
    ).toBeVisible();
  },
};

/**
 * Both tips, a bank charge and a rate date a peer stored that don't decode, shown as written with a
 * note. The card total counts the card tip as 0.
 */
export const UnreadableValues: Story = {
  args: {
    snapshot: dinnerWith({
      cardTipEur: 'three euros',
      cashTipEur: '5,00',
      displayCurrency: 'USD',
      bankUsd: 'about 150 dollars',
      rate: 1.0842,
      rateDate: 'last week',
    }),
  },
};

/** The receipt adds tax and a service charge on top of its items, which add up to its total. */
export const TaxAndServiceCharge: Story = {
  args: { snapshot: dinnerWith({ total: 157.55, tax: 13.7, serviceCharge: 6.85 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
};

/** The items, tax and service charge don't add up to the total printed on the receipt. */
export const TaxTotalMismatch: Story = {
  args: { snapshot: dinnerWith({ total: 160, tax: 13.7, serviceCharge: 6.85 }) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'Items, tax and service charge add up to €157.55; receipt total is €160.00.',
      ),
    ).toBeVisible();
  },
};

/** A tax and a service charge a peer stored that don't decode, shown as written with a note. */
export const UnreadableTaxAndServiceCharge: Story = {
  args: { snapshot: dinnerWith({ tax: '13,70', serviceCharge: 'about seven euros' }) },
};

/** A long restaurant name. */
export const LongTitle: Story = {
  args: {
    snapshot: dinnerWith({
      title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
    }),
  },
};
