import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { useSheetCaller } from '@/components/ui/Sheet.testing';
import { roomIdSchema } from '@/domain/room/roomId';
import { roomSnapshotOf } from '@/sync/receiptStore.testing';

import { RestaurantModal } from './RestaurantModal';
import { fakeViewerLocale } from './viewerLocale.testing';

/** The restaurant's details in a room that stores `meta`, as the room stores them. */
function detailsOf(meta: Readonly<Record<string, unknown>>) {
  const { title, purchasedAt, mealType, address, phone, website } = roomSnapshotOf({
    meta: { title: 'Trattoria Da Enzo', ...meta },
  });
  return { title, purchasedAt, mealType, address, phone, website };
}

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: RestaurantModal,
  // The story holds the sheet as its caller must, so its close, Escape and swipe work: it leaves,
  // then it's gone. `open` below is only where it starts.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return (
      <RestaurantModal
        {...args}
        open={caller.open}
        onClose={caller.onClose}
        onGone={caller.onGone}
      />
    );
  },
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: {
    ...detailsOf({
      purchasedAt: '2026-03-06T19:30',
      mealType: 'Dinner',
      address: 'Via dei Vascellari 29, 00153 Roma RM, Italy',
      phone: '+39 06 581 2260',
      website: 'trattoriadaenzo.it',
    }),
    roomId: roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000002'),
    open: true,
    onClose: fn(),
    onGone: fn(),
  },
} satisfies Meta<typeof RestaurantModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every detail the receipt can have, each linked where it can be. */
export const AllDetails: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '+39 06 581 2260' })).toBeVisible();
  },
};

/** A receipt with nothing about the restaurant on it. */
export const NoDetails: Story = {
  args: detailsOf({}),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('No restaurant details were found on this receipt.'),
    ).toBeVisible();
  },
};

/** A phone, website and date a peer stored that don't decode: shown as written, with a note. */
export const UnreadableDetails: Story = {
  args: detailsOf({
    purchasedAt: 'last Friday',
    phone: 'ask for Enzo',
    website: 'see the menu',
  }),
};

/** A long name and address, which wrap. */
export const LongText: Story = {
  args: detailsOf({
    title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
    address:
      'Piazza Guglielmo Marconi angolo Via della Libertà 128, Scala B, Interno 4, 40017 San Giovanni in Persiceto BO, Italy',
  }),
};
