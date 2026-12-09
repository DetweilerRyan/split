import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { askToConfirm } from './confirmDialog';
import { ModalDialog } from './ModalDialog';
import { ToastContext } from './Toast';

// The confirm dialog's adapter, so a test answers for the person. Its own test covers the dialog.
vi.mock('./confirmDialog', () => ({ askToConfirm: vi.fn() }));

// Reset after each test, so one that fails can't leave its answer for the next.
afterEach(() => vi.mocked(askToConfirm).mockReset());

async function renderDialog(toast = '') {
  const onClose = vi.fn();
  const clickedBehind = vi.fn();
  const screen = await render(
    <ToastContext value={{ message: toast, pause: vi.fn(), resume: vi.fn() }}>
      <button onClick={clickedBehind}>Behind the dialog</button>
      <ModalDialog labelledBy="title" onClose={onClose}>
        <h2 id="title">Share this room</h2>
        <button>Copy link</button>
      </ModalDialog>
    </ToastContext>,
  );
  return {
    screen,
    onClose,
    clickedBehind,
    dialog: screen.getByRole('dialog', { name: 'Share this room' }),
  };
}

/** A page that opens the dialog from a button, and closes it from a button inside it. */
function Opener({ onClose }: { readonly onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Share</button>
      {open && (
        <ModalDialog
          labelledBy="title"
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <h2 id="title">Share this room</h2>
          <button onClick={() => setOpen(false)}>Done</button>
        </ModalDialog>
      )}
    </>
  );
}

async function renderOpener(mode: 'strict' | 'plain' = 'plain') {
  const onClose = vi.fn();
  const page = <Opener onClose={onClose} />;
  const screen = await render(mode === 'strict' ? <StrictMode>{page}</StrictMode> : page);
  const opener = screen.getByRole('button', { name: 'Share' });
  await userEvent.click(opener);
  return { screen, opener, onClose };
}

describe('ModalDialog', () => {
  it('opens named by its heading, with focus inside it', async () => {
    const { dialog } = await renderDialog();
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'Copy link' })).toHaveFocus();
  });

  it('keeps the page behind it from being clicked', async () => {
    const { screen, dialog, clickedBehind } = await renderDialog();
    await expect.element(dialog).toBeVisible();
    // `force` skips Playwright's wait for the button to be clickable, but still clicks where it
    // is, so the modal's top layer and backdrop take the click instead.
    await userEvent.click(screen.getByRole('button', { name: 'Behind the dialog' }), {
      force: true,
    });
    expect(clickedBehind).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const { dialog, onClose } = await renderDialog();
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard('{Escape}');
    // The browser fires `close` in a task after the key press, so retry until it has.
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it('closes on a tap outside it, not on one inside it', async () => {
    const { screen, dialog, onClose } = await renderDialog();
    await userEvent.click(screen.getByRole('heading', { name: 'Share this room' }));
    expect(onClose).not.toHaveBeenCalled();
    // Outside the dialog is its backdrop, which Playwright sees as the page; `force` taps it anyway.
    await userEvent.click(dialog, { position: { x: -8, y: -8 }, force: true });
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  it('fits the viewport and scrolls when its content is taller than the viewport', async () => {
    const screen = await render(
      <ModalDialog labelledBy="title" onClose={vi.fn()}>
        <h2 id="title">Long dialog</h2>
        {/* Opening the dialog focuses its first button, which would otherwise scroll to the end. */}
        <button>At the start</button>
        <div style={{ height: `${window.innerHeight * 2}px` }} />
        <button>At the end</button>
      </ModalDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Long dialog' });
    const end = dialog.getByRole('button', { name: 'At the end' });
    await expect.element(dialog).toBeInViewport({ ratio: 1 });
    await expect.element(end).not.toBeInViewport();
    // A dialog that hides its overflow can still be scrolled from code, so this checks the person
    // can scroll it too.
    expect(getComputedStyle(dialog.element()).overflowY).toBe('auto');
    dialog.element().scrollTop = dialog.element().scrollHeight;
    await expect.element(end).toBeInViewport();
  });

  it('shows the room’s toast inside itself, above its backdrop', async () => {
    const { dialog } = await renderDialog('Room link copied.');
    await expect.element(dialog.getByRole('status')).toHaveTextContent('Room link copied.');
    await expect.element(dialog.getByRole('status')).toBeVisible();
  });

  it('returns focus to the button that opened it when a button inside it closes it', async () => {
    const { screen, opener, onClose } = await renderOpener();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open through React’s development-mode double effect', async () => {
    const { screen, onClose } = await renderOpener('strict');
    const dialog = screen.getByRole('dialog', { name: 'Share this room' });
    // A tap inside it gives the browser time to fire the double effect's `close`.
    await userEvent.click(dialog.getByRole('heading', { name: 'Share this room' }));
    await expect.element(dialog).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks before Escape discards what it holds, and stays open when the person says no', async () => {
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
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Discard your draft?');
    await expect.element(screen.getByRole('dialog', { name: 'Draft' })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape once the person agrees to discard what it holds', async () => {
    const confirm = vi.mocked(askToConfirm).mockReturnValue(true);
    const onClose = vi.fn();
    const screen = await render(
      <ModalDialog labelledBy="draft-title" onClose={onClose} discardWarning="Discard your draft?">
        <h2 id="draft-title">Draft</h2>
        <textarea aria-label="Draft text" />
      </ModalDialog>,
    );
    await userEvent.fill(screen.getByRole('textbox', { name: 'Draft text' }), 'Half a receipt');
    await userEvent.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Discard your draft?');
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  it('asks before a tap outside discards what it holds, and stays open when the person says no', async () => {
    const confirm = vi.mocked(askToConfirm).mockReturnValue(false);
    const onClose = vi.fn();
    const screen = await render(
      <ModalDialog labelledBy="draft-title" onClose={onClose} discardWarning="Discard your draft?">
        <h2 id="draft-title">Draft</h2>
        <textarea aria-label="Draft text" />
      </ModalDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Draft' });
    await userEvent.fill(screen.getByRole('textbox', { name: 'Draft text' }), 'Half a receipt');
    await userEvent.click(dialog, { position: { x: -8, y: -8 }, force: true });
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Discard your draft?');
    await expect.element(dialog).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
