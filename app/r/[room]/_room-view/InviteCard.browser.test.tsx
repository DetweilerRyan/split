import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { InviteCard } from './InviteCard';

const url = 'https://split.example/r/trattoria-luigi-7f3k';

async function renderCard(alone: boolean) {
  const onShare = vi.fn();
  const screen = await render(<InviteCard alone={alone} url={url} onShare={onShare} />);
  return {
    screen,
    onShare,
    rerender: (next: boolean) =>
      screen.rerender(<InviteCard alone={next} url={url} onShare={onShare} />),
  };
}

describe('InviteCard', () => {
  it("shows the room's code and shares the link while you're alone", async () => {
    const { screen, onShare } = await renderCard(true);
    await expect
      .element(screen.getByRole('img', { name: 'QR code for the room link' }))
      .toBeVisible();
    await expect.element(screen.getByText('Splitting with the table?')).toBeVisible();
    await expect.element(screen.getByText('They scan this, or you send the link.')).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: 'Invite more of the table Show QR' }))
      .not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Share link' }));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('folds to one row that opens the share dialog once others are here', async () => {
    const { screen, onShare, rerender } = await renderCard(true);
    await rerender(false);
    await expect
      .element(screen.getByRole('img', { name: 'QR code for the room link' }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: 'Share link' }))
      .not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Invite more of the table Show QR' }));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('changes form at once with reduced motion', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { screen } = await renderCard(false);
    const row = screen.getByRole('button', { name: 'Invite more of the table Show QR' }).element();
    const fold = row.parentElement?.parentElement ?? row;
    expect(getComputedStyle(fold).transitionProperty).toBe('none');
  });
});
