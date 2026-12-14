import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { participantNamed } from '@/sync/receiptStore.testing';
import { IdentityModal } from './IdentityModal';
import { useSheetCaller } from '@/components/ui/Sheet.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);
const jo = participantNamed('Jo', 2);

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

const meta = {
  component: IdentityModal,
  // The story holds the sheet as its caller must, so its close, Escape and swipe work: it leaves,
  // then it's gone. `open` below is only where it starts.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return (
      <IdentityModal {...args} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />
    );
  },
  args: {
    participants: [ryan, sam, jo],
    activeId: sam.id,
    open: true,
    onClose: fn(),
    onGone: fn(),
    onSelect: fn(),
    onAdd: fn(),
    onRemove: fn(),
    scheduler,
    refusalGapMs: 100,
  },
} satisfies Meta<typeof IdentityModal>;

export default meta;
type Story = StoryObj<typeof meta>;

// Picking someone or joining closes the sheet, so no story here does either, to stay open for
// review. IdentityModal's browser tests pin both.

/** Several people, one of them chosen. Each change applies at once, so it closes with Done. */
export const Chosen: Story = {};

/** Several people, one of them chosen, on a small phone. */
export const ChosenSmallPhone: Story = {
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/** No one has joined yet. */
export const NoParticipants: Story = {
  args: { participants: [], activeId: null },
};

/** A name typed, ready to join. */
export const NameTyped: Story = {
  args: { participants: [], activeId: null },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Alex');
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

/** A second Sam, who joined after the first, so the room shows them as "Sam 2". */
const secondSam = participantNamed('Sam', 3, 2);

/**
 * Two people share a name: the second is shown as "Sam 2", the number at the name's size, in
 * regular weight and slate, a shade darker on the chosen card's tint.
 */
export const SharedName: Story = {
  args: { participants: [ryan, sam, jo, secondSam], activeId: secondSam.id },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Sam 2' })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const SharedNameSmallPhone: Story = {
  ...SharedName,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};

/**
 * Join pressed with "Sam", a name on the bill: the sheet asks, under the field, whether you're that
 * Sam, says you'd show as "Sam 2" if not, and advises an initial. Changing the name stops asking.
 */
export const SameNameAsked: Story = {
  args: { activeId: null },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Sam');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    await expect(
      canvas.getByRole('group', { name: "There's already a Sam on this receipt. Is that you?" }),
    ).toBeVisible();
    await expect(canvas.getByText(/^If you're someone else/)).toHaveTextContent(
      "If you're someone else, you'll show as Sam 2.",
    );
    await expect(canvas.getByRole('button', { name: 'No, join as another Sam' })).toBeVisible();
    await expect(args.onAdd).not.toHaveBeenCalled();
  },
};

/** The same, on a small phone. */
export const SameNameAskedSmallPhone: Story = {
  ...SameNameAsked,
  globals: { viewport: { value: 'smallPhone', isRotated: false } },
};
