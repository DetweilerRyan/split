import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { atScrollWhere, CallerOfSheet } from '@/components/ui/Sheet.testing';
import { createScheduler } from '@/utils/scheduler';

import { Toast, ToastContext } from './Toast';
import { topmostAt } from './Toast.testing';

// What shows while a sheet slides away, which only real motion shows.
describe('Toast over a sheet as it moves', () => {
  it('shows in front of a sheet sliding away, so a message raised then is seen', async () => {
    const onGone = vi.fn();
    const screen = await render(
      <>
        <ToastContext
          value={{ message: 'Summary copied.', pause: vi.fn(), resume: vi.fn(), dismiss: vi.fn() }}
        >
          <Toast over="thePage" />
        </ToastContext>
        <CallerOfSheet title="Share" applies="nothing" onClose={vi.fn()} onGone={onGone}>
          <p>A link to copy.</p>
        </CallerOfSheet>
      </>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Share' });
    const close = sheet.getByRole('button', { name: 'Close' });
    await expect.element(close).toBeInViewport({ ratio: 1 });
    const dialog = sheet.element();
    const closeElement = close.element();
    const message = screen.getByText('Summary copied.').element();
    const openTop = closeElement.getBoundingClientRect().top;
    // Read at the first scroll that carries the sheet down, before it can be gone: a read after
    // `userEvent`'s round trip can find it gone under load (#428).
    const seen = atScrollWhere(
      () => closeElement.getBoundingClientRect().top > openTop,
      () => ({ topmost: topmostAt(message, dialog), goneThen: onGone.mock.calls.length > 0 }),
      { waitingFor: 'a scroll that carries the sheet down', scheduler: createScheduler(window) },
    );
    await userEvent.click(close);
    const { topmost, goneThen } = await seen;
    expect(topmost).toBe('the toast');
    // It was still sliding away when the check ran.
    expect(goneThen).toBe(false);
  });
});
