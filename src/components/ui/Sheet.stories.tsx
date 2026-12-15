import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';

import { Sheet } from './Sheet';
import { useSheetCaller } from './Sheet.testing';

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

const meta = {
  component: Sheet,
  // The story holds the sheet as its caller must, so its close, Escape and swipe work: it leaves,
  // then it's gone. `open` below is only where it starts.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return <Sheet {...args} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />;
  },
  args: {
    title: 'There’s already an account named Bob. Is that you?',
    applies: 'nothing',
    open: true,
    onClose: fn(),
    onGone: fn(),
    children: (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Bob signed up 5 minutes ago and has saved 3 drafts.
        </p>
        <button className="button-primary w-full justify-center">Yes, it’s me</button>
        <button className="button-secondary w-full justify-center">No, I’m someone else</button>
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
    title: 'Notifications',
    applies: 'atOnce',
    children: (
      <p className="text-sm text-slate-600">
        Choose what to hear about. Each choice applies at once.
      </p>
    ),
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
    title: 'Contacts',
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
