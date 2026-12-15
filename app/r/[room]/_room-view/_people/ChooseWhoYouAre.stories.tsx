import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { useSheetCaller } from '@/components/ui/Sheet.testing';

import { ChooseWhoYouAre } from './ChooseWhoYouAre';
import { anneMarie, fivePeople, smallPhone } from './people.testing';

const meta = {
  component: ChooseWhoYouAre,
  // The story holds the sheet as its caller must, so its close, Escape and swipe work.
  render: function Render(args) {
    const caller = useSheetCaller(args);
    if (!caller.shown) return <></>;
    return (
      <ChooseWhoYouAre
        {...args}
        open={caller.open}
        onClose={caller.onClose}
        onGone={caller.onGone}
      />
    );
  },
  args: {
    participants: fivePeople,
    youId: anneMarie.id,
    open: true,
    onClose: fn(),
    onGone: fn(),
    onSelect: fn(),
    onPeople: fn(),
  },
  globals: smallPhone,
} satisfies Meta<typeof ChooseWhoYouAre>;

export default meta;
type Story = StoryObj<typeof meta>;

// Picking someone, or People, closes the sheet, so no story here does either, to stay open for
// review.

/**
 * Five people with long names, on a small phone. Your row is tinted and says "You, on this phone"
 * on a second line, so the mark takes no width from the name.
 */
export const YouMarked: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Anne-Marie de la Cruz You, on this phone' }),
    ).toHaveAttribute('aria-current', 'true');
  },
};

/** The same, on a 390px phone. */
export const YouMarkedOnAPhone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
};

/** Not on the bill yet, on a phone that hasn't picked anyone: no row is marked. */
export const NobodyPicked: Story = { args: { youId: null } };

/** Nobody on the bill yet: only the pointer to People. */
export const NobodyYet: Story = { args: { participants: [], youId: null } };
