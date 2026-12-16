// SPIKE (#442), not for merge: a toast lets taps through for its first 500 ms, then a tap
// dismisses it and does nothing else (#441, rule 6). The fake scheduler times both.

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { Toast, ToastContext } from './Toast';
import { useToast } from './useToast';

async function renderToastOverAButton() {
  const scheduler = fakeScheduler();
  const onUnder = vi.fn();
  let show: (text: string) => void = () => undefined;
  function Page() {
    const toast = useToast(scheduler, 4000);
    show = toast.showToast;
    return (
      <ToastContext value={toast}>
        {/* Right where the toast shows, so a tap that passes through lands on it. */}
        <button className="fixed right-4 bottom-4 h-24 w-72" onClick={onUnder}>
          Under the toast
        </button>
        <Toast over="thePage" />
      </ToastContext>
    );
  }
  const screen = await render(<Page />);
  return { screen, scheduler, onUnder, show: (text: string) => show(text) };
}

describe('Toast, tapped', () => {
  it('lets a tap through to what’s under it for its first 500 ms', async () => {
    const { screen, onUnder, show } = await renderToastOverAButton();
    show('Imported 3 receipt items.');
    const message = screen.getByText('Imported 3 receipt items.');
    await expect.element(message).toBeVisible();
    await userEvent.click(message, { force: true });
    expect(onUnder).toHaveBeenCalledTimes(1);
    await expect.element(message).toBeVisible();
  });

  it('dismisses itself, and does nothing else, at a tap after 500 ms', async () => {
    const { screen, onUnder, show, scheduler } = await renderToastOverAButton();
    show('Imported 3 receipt items.');
    const message = screen.getByText('Imported 3 receipt items.');
    await expect.element(message).toBeVisible();
    scheduler.advance(500);
    await userEvent.click(message);
    await expect.element(message).not.toBeInTheDocument();
    expect(onUnder).not.toHaveBeenCalled();
  });

  it('lets taps through again for 500 ms when a new message replaces it', async () => {
    const { screen, onUnder, show, scheduler } = await renderToastOverAButton();
    show('Imported 3 receipt items.');
    scheduler.advance(400);
    show('Copied the link.');
    scheduler.advance(400);
    const message = screen.getByText('Copied the link.');
    await expect.element(message).toBeVisible();
    await userEvent.click(message, { force: true });
    expect(onUnder).toHaveBeenCalledTimes(1);
  });
});
