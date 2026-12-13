import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Sheet } from './Sheet';

const title = 'There’s already a Bob on this receipt. Is that you?';

// In a file of its own, so the browser page is fresh. Chrome lets a page cancel a dialog's `cancel`
// once per user activation, and a click in an earlier test would leave activation. With none, only
// the sheet's own Escape handler keeps the browser from closing it at once on a second Escape.
describe('Sheet on Escape, before any tap', () => {
  it('scrolls closed on Escape, rather than vanishing at once, even pressed twice', async () => {
    const onClose = vi.fn();
    const screen = await render(
      <Sheet title={title} applies="nothing" onClose={onClose}>
        <p>Bob joined 5 minutes ago.</p>
      </Sheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    const closeButton = sheet.getByRole('button', { name: 'Close' }).element();
    await userEvent.keyboard('{Escape}{Escape}');
    // Read at once, with no retry: a sheet the browser closed itself would already be hidden.
    const box = closeButton.getBoundingClientRect();
    expect(box.height > 0 && box.top < window.innerHeight).toBe(true);
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  it('asks again on a second Escape, and stays open when the person says no both times', async () => {
    const onClose = vi.fn();
    const warning = {
      question: 'Discard the name you typed?',
      confirm: vi.fn<(question: string) => boolean>(() => false),
    };
    const screen = await render(
      <Sheet title={title} applies="nothing" onClose={onClose} discardWarning={warning}>
        <p>Bob joined 5 minutes ago.</p>
      </Sheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await userEvent.keyboard('{Escape}{Escape}');
    expect(warning.confirm).toHaveBeenCalledTimes(2);
    await expect.element(sheet).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
