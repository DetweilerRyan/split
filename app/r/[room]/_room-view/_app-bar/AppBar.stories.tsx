import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';
import { roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { AppBar } from './AppBar';
import { fakeViewerLocale } from '../viewerLocale.testing';

/** The purchase time a room reads from `stored`, the text it stores. */
function purchasedAt(stored: string) {
  return roomMetaSchema.parse({ purchasedAt: stored }).purchasedAt;
}

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const meta = {
  component: AppBar,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: {
    title: 'Trattoria Da Enzo',
    purchasedAt: purchasedAt('2026-03-06T19:30'),
    mealType: 'Dinner',
    connection: { status: 'connected' },
    peers: [{ id: 'peer-1', name: 'Alex' }],
    you: null,
    editing: false,
    onDetails: fn(),
    onIdentity: fn(),
    onEdit: fn(),
    onShare: fn(),
  },
  // The bar spans the page, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AppBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the person has said who they are. */
export const NotChosen: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Who are you?' }));
    await expect(args.onIdentity).toHaveBeenCalledOnce();
  },
};

/** The person has chosen who they are, and is editing the receipt. */
export const Editing: Story = {
  args: {
    you: participantNamed('Alex', 0),
    editing: true,
    peers: [
      { id: 'peer-1', name: 'Alex' },
      { id: 'peer-2', name: 'Sam' },
      { id: 'peer-3', name: 'Jo' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Done editing receipt' })).toBeVisible();
  },
};

/**
 * A long title, meal and name. Each truncates with an ellipsis: the name's button stops at a set
 * width, and the receipt's initial and the start of its title, date and meal stay beside it.
 * Below `sm`, Edit and Share show only their icons.
 */
export const LongText: Story = {
  args: {
    title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
    mealType: 'Late dinner with the whole extended family after the wedding',
    you: participantNamed('Maximiliana Konstantinopoulou', 1),
  },
};

/** The same long text on a 320px phone. The name truncates sooner, and nothing scrolls sideways. */
export const LongTextSmallPhone: Story = {
  ...LongText,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/** Before the person has said who they are, on a 320px phone: "Who are you?" stays whole. */
export const NotChosenSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/** Offline, from a receipt with no date or meal on it. */
export const Offline: Story = {
  args: {
    connection: { status: 'disconnected' },
    peers: [],
    purchasedAt: purchasedAt(''),
    mealType: '',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Date not on receipt')).toBeVisible();
    await expect(canvas.getByText('Offline')).toBeVisible();
  },
};

/** Reconnecting, with a purchase time that isn't a date, which shows as written. */
export const Reconnecting: Story = {
  args: {
    connection: { status: 'reconnecting' },
    purchasedAt: purchasedAt('last Friday'),
  },
};

/** A title with no letter to show as its initial. */
export const NoInitial: Story = {
  args: { title: '' },
};
