import { assert, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { CallerOfSheet } from './Sheet.testing';

const title = 'There’s already an account named Bob. Is that you?';

/**
 * Whether `dialog` was sliding away when it closed: the sheet marks it `data-leaving` before it
 * closes it, and a dialog the browser closed itself has no mark. Unlike where the sheet is, this
 * doesn't depend on timing: WebKit's slide takes about 100 ms, which a slow frame under load can
 * pass whole.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a dialog is a DOM node, which a readonly type can't describe.
function slidingWhenClosed(dialog: HTMLDialogElement): Promise<boolean> {
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.hasAttribute('data-leaving')), {
      once: true,
    });
  });
}

// In a file of its own, so the browser page is fresh. Chrome lets a page cancel a dialog's `cancel`
// once per user activation, and a click in an earlier test would leave activation. With none, only
// the sheet's own Escape handler keeps the browser from closing it at once on a second Escape.
describe('Sheet on Escape, before any tap', () => {
  it('scrolls closed on Escape, rather than vanishing at once, even pressed twice', async () => {
    const onClose = vi.fn();
    const onGone = vi.fn();
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={onClose} onGone={onGone}>
        <p>Bob signed up 5 minutes ago.</p>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    const dialog = sheet.element();
    assert(dialog instanceof HTMLDialogElement);
    const sliding = slidingWhenClosed(dialog);
    await userEvent.keyboard('{Escape}{Escape}');
    // A sheet the browser closed itself would vanish at once, with no slide.
    expect(await sliding).toBe(true);
    await expect.poll(() => onGone.mock.calls.length).toBe(1);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks again on a second Escape, and stays open when the person says no both times', async () => {
    const onClose = vi.fn();
    const warning = {
      question: 'Discard the name you typed?',
      confirm: vi.fn<(question: string) => boolean>(() => false),
    };
    const screen = await render(
      <CallerOfSheet
        title={title}
        applies="nothing"
        onClose={onClose}
        onGone={vi.fn()}
        discardWarning={warning}
      >
        <p>Bob signed up 5 minutes ago.</p>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await userEvent.keyboard('{Escape}{Escape}');
    expect(warning.confirm).toHaveBeenCalledTimes(2);
    await expect.element(sheet).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
