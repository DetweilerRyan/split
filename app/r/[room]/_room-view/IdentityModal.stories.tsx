import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { participantNamed } from '@/sync/receiptStore.testing';
import { IdentityModal } from './IdentityModal';
import { fakeScheduler } from '@/utils/scheduler.testing';

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);
const jo = participantNamed('Jo', 2);

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

const meta = {
  component: IdentityModal,
  args: {
    participants: [ryan, sam, jo],
    activeId: sam.id,
    onClose: fn(),
    onSelect: fn(),
    onAdd: fn(),
    onRemove: fn(),
    scheduler,
    refusalGapMs: 100,
  },
} satisfies Meta<typeof IdentityModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Several people, one of them chosen. */
export const Chosen: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Jo' }));
    await expect(args.onSelect).toHaveBeenCalledWith(jo.id);
  },
};

/** No one has joined yet. */
export const NoParticipants: Story = {
  args: { participants: [], activeId: null },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Alex');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    await expect(args.onAdd).toHaveBeenCalledWith('Alex');
  },
};

/** One person, who can't be removed, since a bill needs someone. */
export const OneParticipant: Story = {
  args: { participants: [ryan], activeId: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Remove Ryan' })).toBeNull();
  },
};

/** Long names, which truncate in their cards. */
export const LongNames: Story = {
  args: {
    participants: [
      participantNamed('Maximiliana Konstantinopoulou-Papadimitriou', 0),
      participantNamed('Jean-Baptiste Emmanuel Zorg', 1),
      ryan,
    ],
    activeId: ryan.id,
  },
};

/** A name with no letter or number, refused beside the field, which keeps what was typed. */
export const NameRefused: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const field = canvas.getByRole('textbox', { name: 'Your name' });
    await userEvent.type(field, '!!');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    scheduler.advance(args.refusalGapMs);
    await expect(args.onAdd).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        'A name needs a letter or a number. Add one to join.',
      ),
    );
    await expect(field).toHaveValue('!!');
  },
};
