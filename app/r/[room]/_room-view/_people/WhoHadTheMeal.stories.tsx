import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { bartholomew, anneMarie, fivePeople, ninePeople, smallPhone } from './people.testing';
import { WhoHadTheMeal } from './WhoHadTheMeal';

const meta = {
  component: WhoHadTheMeal,
  args: { participants: fivePeople, onPeople: fn(), className: 'px-4 pt-4' },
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

/** Nobody on the bill yet, as when Claude creates a room without names. */
export const NobodyYet: Story = {
  args: { participants: [] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    await expect(args.onPeople).toHaveBeenCalledOnce();
  },
};

/** People opens the people sheet. */
export const PeopleOpensTheSheet: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'People on this bill' }));
    await expect(args.onPeople).toHaveBeenCalledOnce();
  },
};
