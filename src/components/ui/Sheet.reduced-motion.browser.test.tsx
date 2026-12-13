import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Sheet } from './Sheet';

const title = 'There’s already a Bob on this receipt. Is that you?';

// In a file of its own, so the reduced-motion setting can't reach another file's tests.
describe('Sheet with reduced motion', () => {
  it('is fully open as soon as it renders, rather than rising', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const screen = await render(
      <Sheet title={title} applies="nothing" onClose={vi.fn()}>
        <button>Yes, I’m Bob</button>
      </Sheet>,
    );
    const end = screen.getByRole('button', { name: 'Yes, I’m Bob' }).element();
    // Read at once, with no retry: a sheet that scrolled open smoothly would still be below.
    expect(end.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  it('closes with its close button', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onClose = vi.fn();
    const screen = await render(
      <Sheet title={title} applies="nothing" onClose={onClose}>
        <button>Yes, I’m Bob</button>
      </Sheet>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });
});
