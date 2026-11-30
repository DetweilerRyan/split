import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Toast, ToastContext } from './Toast';

async function renderToast(message: string) {
  const pause = vi.fn();
  const resume = vi.fn();
  const screen = await render(
    <>
      <button>Elsewhere</button>
      <ToastContext value={{ message, pause, resume }}>
        <Toast />
      </ToastContext>
    </>,
  );
  return { screen, pause, resume, status: screen.getByRole('status') };
}

describe('Toast', () => {
  it("shows the room's message as a status, read whole", async () => {
    const { status } = await renderToast('Imported 3 receipt items.');
    await expect.element(status).toHaveTextContent('Imported 3 receipt items.');
    await expect.element(status).toHaveAttribute('aria-atomic', 'true');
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
});
