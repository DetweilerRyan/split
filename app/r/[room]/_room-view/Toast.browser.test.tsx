import { describe, expect, it, vi } from 'vitest';
import { page as browserPage, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Toast, ToastContext, type ToastState } from './Toast';

function page(toast: ToastState) {
  return (
    <>
      <button>Elsewhere</button>
      <ToastContext value={toast}>
        <Toast />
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
        'Exchange rate unavailable offline; showing receipt currency only.',
      );
      const message = status.getByText('Exchange rate unavailable offline', { exact: false });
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
});
