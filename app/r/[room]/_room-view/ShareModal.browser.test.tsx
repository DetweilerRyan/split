import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { ShareModal } from './ShareModal';

const url = linkHrefSchema.parse('https://split.example/r/XhoMLXs_ShmMbgAAAAAAAwy');

async function renderModal(props: Partial<Parameters<typeof ShareModal>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onCopy: vi.fn() };
  const screen = await render(
    <ShareModal url={url} open onGone={vi.fn()} {...handlers} {...props} />,
  );
  return { screen, ...handlers };
}

describe('ShareModal', () => {
  it("shows the room's link and a QR code for it", async () => {
    const { screen } = await renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Share this room' });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole('textbox', { name: 'Room link' })).toHaveValue(url);
    await expect
      .element(dialog.getByRole('img', { name: 'QR code for the room link' }))
      .toBeVisible();
  });

  it('copies the link from its button', async () => {
    const { screen, onCopy, onClose } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(onCopy).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes from its close button', async () => {
    const { screen, onClose } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });
});
