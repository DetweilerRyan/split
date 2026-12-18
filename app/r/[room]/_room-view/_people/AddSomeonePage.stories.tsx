import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { AddSomeonePage } from './AddSomeonePage';
import { fivePeople, smallPhone, connectionFor, offline, reconnecting } from './people.testing';

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

const meta = {
  component: AddSomeonePage,
  args: {
    participants: fivePeople,
    onCancel: fn(),
    onAdd: fn(),
    scheduler,
    refusalGapMs: 100,
    connection: connectionFor(fakeScheduler()),
  },
  globals: smallPhone,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AddSomeonePage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page as it opens: the field focused, the line under it empty but kept. */
export const Empty: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  },
};

/** "Bob" typed: they'd be added as "Bob 3", in one tap. */
export const SharedName: Story = {
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'They’ll show as Bob 3. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Add pressed with nothing typed: refused under the field. */
export const EmptyNameRefused: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    scheduler.advance(args.refusalGapMs);
    await waitFor(() =>
      expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(
        "There's no name yet. Type a name to add them.",
      ),
    );
    await expect(args.onAdd).not.toHaveBeenCalled();
  },
};

/** A long name typed, then the keyboard's Done: added, trimmed. */
export const Added: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Name' }), ' Chiara Lombardi {Enter}');
    await expect(args.onAdd).toHaveBeenCalledWith('Chiara Lombardi');
  },
};

/** Cancel leaves without adding, and without asking. */
export const Cancelled: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Name' }), 'Dmitri');
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await expect(args.onAdd).not.toHaveBeenCalled();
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
