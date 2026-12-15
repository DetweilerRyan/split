import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';
import { roomSnapshotOf } from '@/sync/receiptStore.testing';

import { EditReceiptDrawer } from './EditReceiptDrawer';
import { fakePageHide } from './pageHide.testing';
import { fakeViewerLocale } from './viewerLocale.testing';

/** 2026-03-06 at 19:45 UTC, when a story's rate was last checked. */
const checkedAt = 1_772_826_300_000;

/** A euro receipt shown in dollars. `meta` adds to or changes its details, by the names the room reads them by. */
function receiptWith(meta: Readonly<Record<string, unknown>>) {
  return roomSnapshotOf({
    meta: storedDetails({
      title: 'Trattoria Da Enzo',
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.0842,
      rateDate: '2026-03-06',
      cardTipEur: 3,
      cashTipEur: 10,
      ...meta,
    }),
  });
}

// The editing fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: EditReceiptDrawer,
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
    snapshot: receiptWith({}),
    refresh: { status: 'idle', checkedAt: null },
    onMeta: fn(),
    onCurrency: fn(),
    onDisplayCurrency: fn(),
    onRefreshRate: fn(),
    onRate: fn(),
    onAddItem: fn(),
  },
} satisfies Meta<typeof EditReceiptDrawer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Converting to dollars at a looked-up rate. */
export const Converting: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Refresh' }));
    await expect(args.onRefreshRate).toHaveBeenCalledOnce();
  },
};

/** While a refresh of the rate is out. */
export const Refreshing: Story = {
  args: { refresh: { status: 'refreshing', checkedAt } },
};

/** The rate was refreshed, and changed. */
export const RateUpdated: Story = {
  args: { refresh: { status: 'updated', checkedAt } },
};

/** The refresh failed, such as while offline. */
export const RefreshFailed: Story = {
  args: { refresh: { status: 'failed', checkedAt: null } },
};

/** No conversion, so there's no rate to show. */
export const ReceiptCurrencyOnly: Story = {
  args: { snapshot: receiptWith({ displayCurrency: null, rate: null, rateDate: '' }) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Refresh' })).toBeNull();
  },
};

/** Amounts and a rate date a peer stored that don't decode: blank fields, each with a note. */
export const UnreadableValues: Story = {
  args: {
    snapshot: receiptWith({
      cardTipEur: 'three euros',
      bankUsd: 'about 150 dollars',
      rateDate: 'last week',
    }),
  },
};

/** The receipt adds tax and a service charge, which the room splits by what each person claimed. */
export const TaxAndServiceCharge: Story = {
  args: { snapshot: receiptWith({ tax: 13.7, serviceCharge: 6.85 }) },
};

/** A tax and a service charge a peer stored that don't decode: blank fields, each with a note. */
export const UnreadableTaxAndServiceCharge: Story = {
  args: { snapshot: receiptWith({ tax: '13,70', serviceCharge: 'about seven euros' }) },
};

/** A long title in its field. */
export const LongTitle: Story = {
  args: {
    snapshot: receiptWith({
      title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
    }),
  },
};
