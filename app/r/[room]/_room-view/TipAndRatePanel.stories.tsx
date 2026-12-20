import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';
import { roomSnapshotOf } from '@/sync/receiptStore.testing';

import { fakePageHide } from './pageHide.testing';
import { TipAndRatePanel } from './TipAndRatePanel';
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

// The panel's fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: TipAndRatePanel,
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
    onDisplayCurrency: fn(),
    onRefreshRate: fn(),
    onRate: fn(),
  },
} satisfies Meta<typeof TipAndRatePanel>;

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

/** The receipt recorded the card tip, which nobody changes, and no cash tip, which anyone can add. */
export const CardTipRecorded: Story = {
  args: {
    snapshot: receiptWith({ cashTipEur: 0, tipsRecorded: { cardTipEur: true, cashTipEur: false } }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Already on the receipt')).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: 'Card tip (EUR)' })).toBeNull();
    await expect(canvas.getByRole('textbox', { name: 'Cash tip (EUR)' })).toBeVisible();
  },
};

/** The receipt recorded both tips. */
export const BothTipsRecorded: Story = {
  args: { snapshot: receiptWith({ tipsRecorded: { cardTipEur: true, cashTipEur: true } }) },
};

/** The same on a 320px phone. */
export const BothTipsRecordedSmallPhone: Story = {
  ...BothTipsRecorded,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
