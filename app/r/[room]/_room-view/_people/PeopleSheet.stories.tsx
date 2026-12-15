import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';

import { useSheetCaller } from '@/components/ui/Sheet.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import {
  anneMarie,
  bartholomew,
  bob,
  chiara,
  fivePeople,
  secondBob,
  smallPhone,
} from './people.testing';
import { PeopleSheet } from './PeopleSheet';

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

const meta = {
  component: PeopleSheet,
  // The story holds the sheet as its caller must, so its Done, Escape and swipe work.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return (
      <PeopleSheet {...args} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />
    );
  },
  args: {
    participants: fivePeople,
    youId: anneMarie.id,
    open: true,
    onClose: fn(),
    onGone: fn(),
    onAdd: fn(),
    onRename: fn(),
    onRemove: fn(),
    scheduler,
    refusalGapMs: 100,
  },
  globals: smallPhone,
} satisfies Meta<typeof PeopleSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Five people, with long names that wrap whole, on a small phone. Anne-Marie's row, this phone's,
 * is tinted, and read as "Anne-Marie de la Cruz, you".
 */
export const People: Story = {};

/** The same, on a 390px phone. */
export const PeopleOnAPhone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
};

/** Nobody on the bill yet, as when Claude creates a room without names: only adding. */
export const NobodyYet: Story = { args: { participants: [], youId: null } };

/** One person, who can't be removed, since a bill needs someone. */
export const OnePerson: Story = {
  args: { participants: [anneMarie] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Anne-Marie de la Cruz, you' }));
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

/** Bartholomew's row, opened: his name in the field, the line under it empty but kept. */
export const RowOpen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: bartholomew.name }));
    await expect(
      canvas.getByRole('textbox', { name: `New name for ${bartholomew.name}` }),
    ).toHaveValue(bartholomew.name);
  },
};

/** Chiara renamed "Bob", typed but not saved: she'd show as "Bob 3", and an initial helps. */
export const RenamingSomeoneToASharedName: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: chiara.name }));
    const field = canvas.getByRole('textbox', { name: `New name for ${chiara.name}` });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'They’ll show as Bob 3. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Your own row renamed "Bob", typed but not saved: worded for you. */
export const RenamingYourselfToASharedName: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Anne-Marie de la Cruz, you' }));
    const field = canvas.getByRole('textbox', { name: 'Your name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'You’ll show as Bob 3. An initial, like “Bob M.”, helps.',
    );
  },
};

/**
 * Bartholomew, added first, renamed "Bob": by join order he'd show as "Bob", and the Bob already
 * here as "Bob 2" (#401).
 */
export const RenamingSomeoneAddedEarlierToASharedName: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: bartholomew.name }));
    const field = canvas.getByRole('textbox', { name: `New name for ${bartholomew.name}` });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'They’ll show as Bob, and the Bob already here as Bob 2. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Save pressed with Bob 2's field empty: refused beside it, and Bob 2 keeps the name. */
export const EmptyNameRefused: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Bob 2' }));
    const field = canvas.getByRole('textbox', { name: 'New name for Bob 2' });
    await userEvent.clear(field);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    scheduler.advance(args.refusalGapMs);
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription("There's no name yet. Type a name to save it."),
    );
    await expect(args.onRename).not.toHaveBeenCalled();
  },
};

/** Remove pressed in Bob 2's open row: asked in the row, before anything is removed. */
export const AskingToRemove: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Bob 2' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Bob 2' }));
    await expect(
      canvas.getByRole('group', {
        name: 'Remove Bob 2 from the bill? Their claims go too, and can’t be brought back.',
      }),
    ).toBeVisible();
    await expect(args.onRemove).not.toHaveBeenCalled();
  },
};

/** "Bob" typed to add someone: they'd be added as "Bob 3", in one tap. */
export const AddingASharedName: Story = {
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Add someone' });
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'They’ll show as Bob 3. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Add pressed with nothing typed: refused beside the field. */
export const EmptyAddRefused: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    scheduler.advance(args.refusalGapMs);
    await waitFor(() =>
      expect(canvas.getByRole('textbox', { name: 'Add someone' })).toHaveAccessibleDescription(
        "There's no name yet. Type a name to add them.",
      ),
    );
    await expect(args.onAdd).not.toHaveBeenCalled();
  },
};

/** Two people with the same name: the second is shown as "Bob 2", the number in regular weight. */
export const SharedName: Story = {
  args: { participants: [bob, secondBob, anneMarie] },
};
