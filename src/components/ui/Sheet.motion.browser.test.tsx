import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { CallerOfSheet } from './Sheet.testing';

const title = 'There’s already an account named Bob. Is that you?';

// In a file of its own, so the reduced-motion setting can't reach another file's tests.
describe('Sheet with reduced motion', () => {
  it('is fully open as soon as it renders, rather than rising', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button>Yes, it’s me</button>
      </CallerOfSheet>,
    );
    const end = screen.getByRole('button', { name: 'Yes, it’s me' }).element();
    // Read at once, with no retry: a sheet that scrolled open smoothly would still be below.
    expect(end.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  it('closes with its close button', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onGone = vi.fn();
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={onGone}>
        <button>Yes, it’s me</button>
      </CallerOfSheet>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.poll(() => onGone.mock.calls.length).toBe(1);
    await expect.element(screen.getByRole('dialog', { name: title })).not.toBeInTheDocument();
  });
});
