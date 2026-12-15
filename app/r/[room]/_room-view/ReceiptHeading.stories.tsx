import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { roomMetaSchema } from '@/domain/receipt/roomSnapshot';

import { ReceiptHeading } from './ReceiptHeading';
import { fakeViewerLocale } from './viewerLocale.testing';

/** The purchase time a room reads from `stored`, the text it stores. */
function purchasedAt(stored: string) {
  return roomMetaSchema.parse({ purchasedAt: stored }).purchasedAt;
}

// Times are written in the viewer's locale and time zone, which the room's root provides. The story
// provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: ReceiptHeading,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: {
    title: 'Trattoria Luigi del Porto Vecchio',
    mealType: 'Late dinner',
    purchasedAt: purchasedAt('2026-03-06T21:45'),
    address: '12 Harbour Street, Porto Vecchio',
    onDetails: fn(),
  },
  // The heading lines up with the page's column, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ReceiptHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

/** The meal over the restaurant, when it was, where, and the way into its details. */
export const MealAndRestaurant: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Late dinner at Trattoria Luigi del Porto Vecchio',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Phone, website and directions' }));
    await expect(args.onDetails).toHaveBeenCalledOnce();
  },
};

/** The same on a 320px phone, where the name wraps. */
export const MealAndRestaurantSmallPhone: Story = { globals: smallPhone };

/** A receipt with no meal, no time and no address: the restaurant alone, and only its date. */
export const NoMealTimeOrAddress: Story = {
  args: { mealType: '', purchasedAt: purchasedAt('2026-03-06'), address: '' },
  globals: smallPhone,
};

/** A receipt with no date at all: the date line is left out. */
export const NoDate: Story = {
  args: { purchasedAt: purchasedAt('') },
};

/** A date that isn't one, shown as written, with a note. */
export const UnreadableDate: Story = {
  args: { purchasedAt: purchasedAt('last Friday') },
};

/** A very long restaurant name and meal on a 320px phone: each wraps, and nothing is cut short. */
export const LongNameSmallPhone: Story = {
  args: {
    title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
    mealType: 'Birthday lunch',
    address: 'Via della Circonvallazione Nord-Occidentale 1234, San Giovanni in Persiceto',
  },
  globals: smallPhone,
};
