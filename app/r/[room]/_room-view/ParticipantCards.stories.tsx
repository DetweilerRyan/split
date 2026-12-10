import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';
import { participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';
import { ParticipantCards } from './ParticipantCards';
import { fakeViewerLocale } from './viewerLocale.testing';

const ryan = participantNamed('Ryan', 0);
const jameson = participantNamed('Jameson', 1);

/**
 * Ryan ate €100 and Jameson €37 of a €140 card payment (€3 card tip), with a €10 cash tip. `meta`
 * adds to or changes the room's details, as the room stores them.
 */
function dinnerWith(meta: Readonly<Record<string, unknown>>) {
  return roomSnapshotOf({
    meta: { title: 'Dinner', currency: 'EUR', cardTipEur: 3, cashTipEur: 10, ...meta },
    participants: [ryan, jameson],
    items: [
      { name: 'Meal A', eur: 100, claimedBy: [ryan] },
      { name: 'Meal B', eur: 37, claimedBy: [jameson] },
    ],
  });
}

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: ParticipantCards,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: { snapshot: dinnerWith({}) },
} satisfies Meta<typeof ParticipantCards>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Totals in the receipt's own currency. */
export const ReceiptCurrency: Story = {};

/** Shares converted at the rate the bank charge gives: $154 for €140. */
export const ConvertedByBankCharge: Story = {
  args: { snapshot: dinnerWith({ displayCurrency: 'USD', bankUsd: 154 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/based on bank charge$/)).toBeVisible();
  },
};

/** Shares converted at a looked-up rate, before the bank charge is known, marked as estimates. */
export const ConvertedByEstimatedRate: Story = {
  args: {
    snapshot: dinnerWith({ displayCurrency: 'USD', rate: 1.0842, rateDate: '2026-03-06' }),
  },
};

/** Both tips a peer stored that don't decode: each card counts them as 0, and says so. */
export const UnreadableTips: Story = {
  args: { snapshot: dinnerWith({ cardTipEur: 'three euros', cashTipEur: '10,00' }) },
};

/**
 * The receipt adds €13.70 tax and a €2.74 service charge: each person pays a part of each, in
 * proportion to what they ate.
 */
export const TaxAndServiceCharge: Story = {
  args: { snapshot: dinnerWith({ tax: 13.7, serviceCharge: 2.74 }) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Items €100.00 · tax €10.00 · service charge €2.00 · tips €9.49'),
    ).toBeVisible();
  },
};

/** A tax a peer stored that doesn't decode: each card counts it as 0, and says so. */
export const UnreadableTax: Story = {
  args: { snapshot: dinnerWith({ tax: 'ten euros', serviceCharge: 2.74 }) },
};

const table = [
  participantNamed('Maximiliana Konstantinopoulou-Papadimitriou', 0),
  participantNamed('Jean-Baptiste Emmanuel Zorg', 1),
  participantNamed('Ana', 2),
  participantNamed('Siddharth', 3),
];

/** Many people, with long names, sharing one item. */
export const LongNames: Story = {
  args: {
    snapshot: roomSnapshotOf({
      meta: { currency: 'EUR' },
      participants: table,
      items: [{ name: 'Tasting menu', eur: 480, claimedBy: table }],
    }),
  },
};

/** No one has joined yet. */
export const NoParticipants: Story = {
  args: { snapshot: roomSnapshotOf({}) },
};
