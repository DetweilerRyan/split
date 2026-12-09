import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { askToConfirm } from './confirmDialog';
import { ModalDialog } from './ModalDialog';

// The confirm dialog's adapter, so a test answers for the person. Its own test covers the dialog.
vi.mock('./confirmDialog', () => ({ askToConfirm: vi.fn() }));

// Reset after each test, so one that fails can't leave its answer for the next.
afterEach(() => vi.mocked(askToConfirm).mockReset());

// In a file of its own, so the browser page is fresh. Chrome lets a page cancel a dialog's `cancel`
// once per user activation, and a click in an earlier test in the same file leaves activation that
// would let the old code pass this test. See testing conventions on files that need a fresh page.
describe('ModalDialog on a second Escape', () => {
  it('asks again on a second Escape, and stays open when the person says no both times', async () => {
    const confirm = vi.mocked(askToConfirm).mockReturnValue(false);
    const onClose = vi.fn();
    const screen = await render(
      <ModalDialog labelledBy="draft-title" onClose={onClose} discardWarning="Discard your draft?">
        <h2 id="draft-title">Draft</h2>
        <textarea aria-label="Draft text" />
      </ModalDialog>,
    );
    await userEvent.fill(screen.getByRole('textbox', { name: 'Draft text' }), 'Half a receipt');
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledTimes(2);
    await expect.element(screen.getByRole('dialog', { name: 'Draft' })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
