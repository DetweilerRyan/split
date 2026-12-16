import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page as browserPage, userEvent } from 'vitest/browser';

import { atScrollWhere, CallerOfSheet } from '@/components/ui/Sheet.testing';

import { Toast, ToastContext, type ToastState } from './Toast';

function page(toast: ToastState) {
  return (
    <>
      <button>Elsewhere</button>
      <ToastContext value={toast}>
        <Toast over="thePage" />
      </ToastContext>
    </>
  );
}

async function renderToast(message: string) {
  const pause = vi.fn();
  const resume = vi.fn();
  const screen = await render(page({ message, pause, resume }));
  // The mouse stays where the last test left it, which may be where this toast now sits, and the
  // browser can then send it the pointer. So each test starts with the pointer elsewhere.
  await userEvent.hover(screen.getByRole('button', { name: 'Elsewhere' }));
  pause.mockClear();
  resume.mockClear();
  return { screen, pause, resume, status: screen.getByRole('status') };
}

// `userEvent` moves only a mouse, so a touch or pen pointer is dispatched by hand. React makes
// `pointerenter` and `pointerleave` from the `pointerover` and `pointerout` that bubble to its root.
function pointer(type: 'pointerover' | 'pointerout', pointerType: string) {
  return new PointerEvent(type, { bubbles: true, pointerType });
}

describe('Toast', () => {
  it("shows the room's message as a status, read whole", async () => {
    const { status } = await renderToast('Imported 3 receipt items.');
    await expect.element(status).toHaveTextContent('Imported 3 receipt items.');
    await expect.element(status).toHaveAttribute('aria-atomic', 'true');
  });

  it('keeps a long message 1rem from both edges of a 320px screen', async () => {
    const { innerWidth, innerHeight } = window;
    await browserPage.viewport(320, 568);
    try {
      const { status } = await renderToast(
        "Couldn't get a rate. Type one, or refresh when you're online.",
      );
      const message = status.getByText("Couldn't get a rate", { exact: false });
      const { left, right } = message.element().getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(16);
      expect(right).toBeLessThanOrEqual(320 - 16);
    } finally {
      await browserPage.viewport(innerWidth, innerHeight);
    }
  });

  it('keeps an empty status in the page while there is no message', async () => {
    const { status } = await renderToast('');
    await expect.element(status).toBeInTheDocument();
    await expect.element(status).toHaveTextContent('');
  });

  it("names the page's toast for a view transition, so a list's sliding rows draw under it", async () => {
    const { status } = await renderToast('Imported 3 receipt items.');
    expect(getComputedStyle(status.element()).viewTransitionName).toBe('toast');
  });

  it("leaves a sheet's toast unnamed, since two elements with one name would stop a transition", async () => {
    const screen = await render(
      <ToastContext value={{ message: 'Saved.', pause: vi.fn(), resume: vi.fn() }}>
        <Toast over="aSheet" />
      </ToastContext>,
    );
    expect(getComputedStyle(screen.getByRole('status').element()).viewTransitionName).toBe('none');
  });

  it('holds the message up while the pointer is over it', async () => {
    const { screen, status, pause, resume } = await renderToast('Room link copied.');
    await userEvent.hover(status.getByText('Room link copied.'));
    expect(pause).toHaveBeenCalledOnce();
    await userEvent.hover(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(resume).toHaveBeenCalledOnce();
  });

  it.each(['touch', 'pen'])(
    'lets a %s pointer pass over without holding the message up',
    async (pointerType) => {
      const { status, pause, resume } = await renderToast('Room link copied.');
      const text = status.getByText('Room link copied.').element();
      text.dispatchEvent(pointer('pointerover', pointerType));
      text.dispatchEvent(pointer('pointerout', pointerType));
      expect(pause).not.toHaveBeenCalled();
      expect(resume).not.toHaveBeenCalled();
    },
  );

  it('lets the message clear when it unmounts while the pointer holds it, with the latest resume', async () => {
    const { screen, status, pause, resume } = await renderToast('Room link copied.');
    await userEvent.hover(status.getByText('Room link copied.'));
    const latestResume = vi.fn();
    await screen.rerender(page({ message: 'Room link copied.', pause, resume: latestResume }));
    await screen.unmount();
    expect(resume).not.toHaveBeenCalled();
    expect(latestResume).toHaveBeenCalledOnce();
  });

  it('leaves the message alone when it unmounts with nothing held', async () => {
    const { screen, resume } = await renderToast('Room link copied.');
    await screen.unmount();
    expect(resume).not.toHaveBeenCalled();
  });

  it('shows in front of a sheet sliding away, so a message raised then is seen', async () => {
    const onGone = vi.fn();
    const screen = await render(
      <>
        <ToastContext value={{ message: 'Summary copied.', pause: vi.fn(), resume: vi.fn() }}>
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
      { waitingFor: 'a scroll that carries the sheet down' },
    );
    await userEvent.click(close);
    const { topmost, goneThen } = await seen;
    expect(topmost).toBe('the toast');
    // It was still sliding away when the check ran.
    expect(goneThen).toBe(false);
  });

  it('stays behind an open sheet, which is in the browser’s top layer', async () => {
    const screen = await render(
      <>
        <ToastContext value={{ message: 'Summary copied.', pause: vi.fn(), resume: vi.fn() }}>
          <Toast over="thePage" />
        </ToastContext>
        <CallerOfSheet title="Share" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <p>A link to copy.</p>
        </CallerOfSheet>
      </>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Share' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    expect(topmostAt(screen.getByText('Summary copied.').element(), sheet.element())).toBe(
      'the sheet',
    );
  });
});

/**
 * What a person sees on top at the middle of `message`: the toast, or the sheet `dialog`. A
 * leaving sheet is inert, which a browser's hit test passes through, so the check lifts that for
 * one synchronous read, before the browser paints again.
 */
function topmostAt(
  message: { readonly getBoundingClientRect: () => DOMRect },
  dialog: {
    readonly hasAttribute: (name: string) => boolean;
    readonly toggleAttribute: (name: string, force: boolean) => boolean;
  },
) {
  const box = message.getBoundingClientRect();
  const inert = dialog.hasAttribute('inert');
  dialog.toggleAttribute('inert', false);
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  dialog.toggleAttribute('inert', inert);
  if (top === message) return 'the toast';
  return top?.closest('dialog') === dialog ? 'the sheet' : 'something else';
}
