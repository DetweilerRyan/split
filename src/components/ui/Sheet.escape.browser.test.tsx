import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { CallerOfSheet } from './Sheet.testing';

const title = 'There’s already an account named Bob. Is that you?';

/**
 * Where `element` is a frame after the second Escape, read in the page. The sheet scrolls closed
 * in about 100 ms in WebKit, so a read after `userEvent.keyboard` returns, a round trip to
 * Playwright, could come after the scroll ends under load.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an element is a DOM node, which a readonly type can't describe.
function boxAFrameAfterTheSecondEscape(element: Element): Promise<DOMRect> {
  return new Promise((resolve) => {
    let escapes = 0;
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a keyboard event's target is a DOM node, which a readonly type can't describe.
    function pressed({ key }: Readonly<KeyboardEvent>) {
      if (key !== 'Escape' || ++escapes < 2) return;
      document.removeEventListener('keydown', pressed, true);
      requestAnimationFrame(() => resolve(element.getBoundingClientRect()));
    }
    document.addEventListener('keydown', pressed, true);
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
    const closeButton = sheet.getByRole('button', { name: 'Close' }).element();
    const boxAfterEscapes = boxAFrameAfterTheSecondEscape(closeButton);
    await userEvent.keyboard('{Escape}{Escape}');
    // A frame after, a sheet the browser closed itself would already be hidden.
    const box = await boxAfterEscapes;
    expect(box.height > 0 && box.top < window.innerHeight).toBe(true);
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
