import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { fakeScheduler } from '@/utils/scheduler.testing';

import {
  PEOPLE_HREF,
  anneMarie,
  bartholomew,
  fivePeople,
  ninePeople,
  personHref,
  smallPhone,
  connectionFor,
  offline,
  reconnecting,
} from './people.testing';
import { PeoplePage } from './PeoplePage';

const meta = {
  component: PeoplePage,
  args: {
    participants: fivePeople,
    youId: anneMarie.id,
    onBack: fn(),
    personHref,
    addHref: `${PEOPLE_HREF}/new`,
    returnedFrom: null,
    connection: connectionFor(fakeScheduler()),
  },
  globals: smallPhone,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof PeoplePage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Five people, with long names that wrap whole beside their circles, on a small phone. Bob and Bob 2
 * both have a "B" circle, in different colours, and are told apart by the number beside the name.
 * Anne-Marie's row, this phone's, is tinted and says "You, on this phone" under her name.
 */
export const People: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Bartholomew Fitzgerald-Ramírez' }),
    ).toHaveAttribute('href', personHref(bartholomew.id));
  },
};

/** The same, on a 390px phone. */
export const PeopleOnAPhone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
};

/** Nine people, more than a small phone shows: the list scrolls under the bar. */
export const NinePeople: Story = { args: { participants: ninePeople } };

/** Nobody on the bill yet, as when Claude creates a room without names: only adding. */
export const NobodyYet: Story = { args: { participants: [], youId: null } };

/** Back leaves for the room. */
export const Back: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Back' }));
    await expect(args.onBack).toHaveBeenCalledOnce();
  },
};

/**
 * Offline, as the room's bar shows it: the strip under the bar says changes will sync when the
 * phone reconnects, and a screen reader hears the room's status.
 */
export const Offline: Story = {
  args: { connection: connectionFor(fakeScheduler(), offline) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Offline. Your changes will sync when you reconnect.'),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Offline. 2 people were here. Your changes will sync when you reconnect.',
    );
  },
};

/**
 * Reconnecting: the strip under the bar says so quietly, since these pages have no faces or Share to
 * show it as the room does, and a screen reader hears it too.
 */
export const Reconnecting: Story = {
  args: { connection: connectionFor(fakeScheduler(), reconnecting) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Reconnecting.')).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Reconnecting. 2 people were here.');
  },
};
