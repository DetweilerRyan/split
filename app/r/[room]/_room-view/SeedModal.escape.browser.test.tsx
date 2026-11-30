import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PRESETS } from '@/data/presets';
import { encodeSeed } from '@/sync/seedCodec';
import { SeedModal } from './SeedModal';

const plitvice = PRESETS.plitvice;

async function renderModal() {
  const handlers = {
    onClose: vi.fn(),
    onImport: vi.fn(),
    onPreset: vi.fn(),
    onBlankRoom: vi.fn(),
  };
  const screen = await render(<SeedModal {...handlers} />);
  const field = screen.getByRole('textbox', {
    name: 'Paste seed JSON, compressed seed, or share link',
  });
  return { screen, field, ...handlers };
}

// In a file of its own, so the browser page is fresh. Chrome lets a page cancel a dialog's `cancel`
// once per user activation, and a click in an earlier test in the same file leaves activation that
// would let the old code pass this test. See testing conventions on files that need a fresh page.
describe('SeedModal on a second Escape', () => {
  it('asks again on a second Escape, and stays open when the person says no both times', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { screen, field, onClose } = await renderModal();
    await userEvent.fill(field, encodeSeed(plitvice));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledTimes(2);
    await expect
      .element(screen.getByRole('dialog', { name: 'Seed and receipt presets' }))
      .toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});
