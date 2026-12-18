import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { onceItTakes } from '@/components/ui/tapGuard.play.testing';

import { Toast, ToastContext, type ToastState } from './Toast';

/** The toast's state while it shows `message`, with fakes for holding it up and dismissing it. */
function showing(message: string): ToastState {
  return { message, pause: fn(), resume: fn(), dismiss: fn() };
}

const copied = showing('Room link copied.');

const meta = {
  component: Toast,
  args: { over: 'thePage' },
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A short message, as after copying the room's link. A mouse over it holds it up. */
export const Message: Story = {
  render: () => (
    <ToastContext value={copied}>
      <Toast over="thePage" />
    </ToastContext>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    // Taps and the mouse pass through it at first, as through any notice. The mouse comes in from
    // the page each time, so each try enters it afresh.
    await onceItTakes(
      async () => {
        await userEvent.hover(canvasElement);
        await userEvent.hover(canvas.getByText('Room link copied.'));
      },
      () => expect(copied.pause).toHaveBeenCalled(),
    );
  },
};

/**
 * The room's longest message, shown when the exchange rate can't load offline. On a phone it wraps,
 * 1rem from each edge.
 */
export const OfflineRate: Story = {
  render: () => (
    <ToastContext value={showing("Couldn't get a rate. Type one, or refresh when you're online.")}>
      <Toast over="thePage" />
    </ToastContext>
  ),
};

/** No message: the status region is there, empty, so a screen reader hears the next one. */
export const NoMessage: Story = {
  render: () => (
    <ToastContext value={showing('')}>
      <Toast over="thePage" />
    </ToastContext>
  ),
};
