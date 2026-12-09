import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ModalDialog } from './ModalDialog';

/** A discard warning whose confirm dialog the person answers with `answer`, every time. */
function discardWarning(answer: boolean) {
  return {
    question: 'Discard your draft?',
    confirm: vi.fn<(question: string) => boolean>(() => answer),
  };
}

// In a file of its own, so the browser page is fresh. Chrome lets a page cancel a dialog's `cancel`
// once per user activation, and a click in an earlier test in the same file leaves activation that
// would let the old code pass this test. See testing conventions on files that need a fresh page.
describe('ModalDialog on a second Escape', () => {
  it('asks again on a second Escape, and stays open when the person says no both times', async () => {
    const warning = discardWarning(false);
    const onClose = vi.fn();
    const screen = await render(
      <ModalDialog labelledBy="draft-title" onClose={onClose} discardWarning={warning}>
        <h2 id="draft-title">Draft</h2>
        <textarea aria-label="Draft text" />
      </ModalDialog>,
    );
    await userEvent.fill(screen.getByRole('textbox', { name: 'Draft text' }), 'Half a receipt');
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    expect(warning.confirm).toHaveBeenCalledTimes(2);
    await expect.element(screen.getByRole('dialog', { name: 'Draft' })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
