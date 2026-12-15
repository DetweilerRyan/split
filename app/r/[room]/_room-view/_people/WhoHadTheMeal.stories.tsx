import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import {
  PEOPLE_HREF,
  anneMarie,
  bartholomew,
  fivePeople,
  ninePeople,
  smallPhone,
} from './people.testing';
import { WhoHadTheMeal } from './WhoHadTheMeal';

const meta = {
  component: WhoHadTheMeal,
  args: { participants: fivePeople, peopleHref: PEOPLE_HREF, className: 'px-4 pt-4' },
  globals: smallPhone,
} satisfies Meta<typeof WhoHadTheMeal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two people, with long names, on a small phone. */
export const TwoPeople: Story = { args: { participants: [bartholomew, anneMarie] } };

/** Five people, two of them Bob, the second shown as "Bob 2". */
export const FivePeople: Story = {};

/** Nine people, whose chips wrap onto several lines, with People at the end. */
export const NinePeople: Story = { args: { participants: ninePeople } };

/** The same nine, on a 390px phone. */
export const NinePeopleOnAPhone: Story = {
  args: { participants: ninePeople },
  globals: { viewport: { value: 'phone', isRotated: false } },
};

/** Nobody on the bill yet, as when Claude creates a room without names: "Add people" leads to People. */
export const NobodyYet: Story = {
  args: { participants: [] },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: 'Add people' })).toHaveAttribute(
      'href',
      args.peopleHref,
    );
  },
};

/** People is a link to the People page under the room. */
export const PeopleLinksToThePeoplePage: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: 'People on this bill' })).toHaveAttribute(
      'href',
      args.peopleHref,
    );
  },
};
