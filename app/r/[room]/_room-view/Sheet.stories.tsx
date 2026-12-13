import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';
import { Sheet } from './Sheet';

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

const meta = {
  component: Sheet,
  args: {
    title: 'There’s already a Bob on this receipt. Is that you?',
    applies: 'nothing',
    onClose: fn(),
    children: (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Bob joined 5 minutes ago and has claimed 3 items.</p>
        <button className="button-primary w-full justify-center">Yes, I’m Bob</button>
        <button className="button-secondary w-full justify-center">No, I’m a different Bob</button>
      </div>
    ),
  },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Open, with a question and its two answers. */
export const Open: Story = {};

/** Open on a small phone, where the title wraps. */
export const OpenSmallPhone: Story = { globals: smallPhone };

/** A sheet whose changes apply as they're made, which closes with Done. */
export const ClosesWithDone: Story = {
  args: {
    title: 'Who are you on this bill?',
    applies: 'atOnce',
    children: <p className="text-sm text-slate-600">Pick your name, or add it.</p>,
  },
};

/** The same on a small phone. */
export const ClosesWithDoneSmallPhone: Story = { ...ClosesWithDone, globals: smallPhone };

const people = [
  'Ana',
  'Bob',
  'Chen',
  'Dara',
  'Enzo',
  'Fatima',
  'Gus',
  'Hana',
  'Ivan',
  'Jo',
  'Kemal',
  'Lena',
  'Mo',
  'Nia',
  'Oskar',
  'Priya',
  'Quinn',
  'Rosa',
  'Sam',
  'Tariq',
  'Uma',
  'Viktor',
  'Wen',
  'Yusuf',
];

/** Content taller than the screen, which scrolls inside the sheet below its heading. */
export const LongContent: Story = {
  args: {
    title: 'Who’s at the table',
    children: (
      <ul className="divide-y divide-slate-100">
        {people.map((name) => (
          <li key={name} className="py-3 text-sm font-semibold">
            {name}
          </li>
        ))}
      </ul>
    ),
  },
};

/** Content taller than a small phone's screen. */
export const LongContentSmallPhone: Story = { ...LongContent, globals: smallPhone };
