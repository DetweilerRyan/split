import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';

import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';
import { storeHolding } from '@/sync/receiptStore.testing';

import type { RateFetcher } from './exchangeRateState';
import { fakeRateFetcher } from './exchangeRateState.testing';
import { fakePageHide } from './pageHide.testing';
import { ReceiptEditor } from './ReceiptEditor';
import { fakeViewerLocale } from './viewerLocale.testing';

/** 2026-03-07 at 19:45 UTC, the time a story's clock stands at, when a rate is checked. */
function now() {
  return 1_772_912_700_000;
}

/** A euro receipt, shown in dollars at a rate looked up the day before. */
const converting = {
  title: 'Trattoria Da Enzo',
  currency: 'EUR',
  displayCurrency: 'USD',
  rate: 1.0842,
  rateDate: '2026-03-06',
  cardTipEur: 3,
};

type EditorProps = {
  /** The receipt's details, as the room stores them. */
  readonly meta: Readonly<Record<string, unknown>>;
  readonly rateFetcher: RateFetcher;
  readonly notify: (message: string) => void;
};

/**
 * The editor as the room's root binds it, over a store holding a receipt with `meta`, and a clock
 * that stands still. Each story starts from a store of its own, so a play starts afresh.
 */
function BoundEditor({ meta, rateFetcher, notify }: EditorProps) {
  const [deps] = useState(() => ({
    store: storeHolding({ meta: storedDetails(meta) }),
    rateFetcher,
    now,
  }));
  return <ReceiptEditor deps={deps} notify={notify} />;
}

// The editing fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: BoundEditor,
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
    meta: converting,
    rateFetcher: fakeRateFetcher({
      cached: { rate: 1.0842, date: '2026-03-06' },
      fresh: { rate: 1.0871, date: '2026-03-07' },
    }),
    notify: fn(),
  },
} satisfies Meta<typeof BoundEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Converting the receipt to dollars at a rate looked up the day before. */
export const Converting: Story = {};

/** Refreshing the rate gets a new one, checked at the clock's time. */
export const RateRefreshed: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Refresh' }));
    await expect(await canvas.findByText('Rate updated')).toBeVisible();
    await expect(canvas.getByText('Checked 7:45 PM')).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: /^Rate/ })).toHaveValue('1.0871');
  },
};

/** Refreshing the rate fails, as offline, so the editor keeps the day-old rate and says so. */
export const RefreshFailed: Story = {
  args: {
    rateFetcher: fakeRateFetcher({ cached: { rate: 1.0842, date: '2026-03-06' }, fresh: null }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Refresh' }));
    await expect(
      await canvas.findByText("Couldn't refresh – showing the rate from 2026-03-06."),
    ).toBeVisible();
  },
};

/** Choosing a currency to convert to while offline: no rate comes, and the person is told so. */
export const RateUnavailable: Story = {
  args: {
    meta: { title: 'Trattoria Da Enzo', currency: 'EUR' },
    rateFetcher: fakeRateFetcher({ cached: null, fresh: null }),
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    await expect(args.notify).toHaveBeenCalledWith(
      "Couldn't get a rate. Type one, or refresh when you're online.",
    );
  },
};
