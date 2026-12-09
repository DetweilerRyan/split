import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';
import { Toast, ToastContext, type ToastState } from './Toast';

/** The toast's state while it shows `message`, with fakes for holding it up. */
function showing(message: string): ToastState {
  return { message, pause: fn(), resume: fn() };
}

const copied = showing('Room link copied');

const meta = {
  component: Toast,
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A short message. A mouse over it holds it up. */
export const Message: Story = {
  render: () => (
    <ToastContext value={copied}>
      <Toast />
    </ToastContext>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByText('Room link copied'));
    await expect(copied.pause).toHaveBeenCalled();
  },
};

/** A long message, which wraps within the screen. */
export const LongMessage: Story = {
  render: () => (
    <ToastContext
      value={showing(
        "Exchange rates are unavailable offline. The receipt keeps the last rate you saw until you're back online.",
      )}
    >
      <Toast />
    </ToastContext>
  ),
};

/** No message: the status region is there, empty, so a screen reader hears the next one. */
export const NoMessage: Story = {
  render: () => (
    <ToastContext value={showing('')}>
      <Toast />
    </ToastContext>
  ),
};
