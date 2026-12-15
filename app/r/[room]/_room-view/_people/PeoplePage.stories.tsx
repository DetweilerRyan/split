import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import {
  PEOPLE_HREF,
  anneMarie,
  bartholomew,
  fivePeople,
  ninePeople,
  personHref,
  smallPhone,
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
