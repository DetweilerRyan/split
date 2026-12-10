import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';
import { InviteCard } from './InviteCard';

const url = 'https://split.example/r/trattoria-luigi-7f3k';

const justYou: WhoIsHere = { status: 'online', here: [] };
const withBea: WhoIsHere = { status: 'online', here: [{ id: '1', name: 'Bea' }] };

async function renderCard(whoIsHere: WhoIsHere) {
  const onShare = vi.fn();
  const screen = await render(<InviteCard whoIsHere={whoIsHere} url={url} onShare={onShare} />);
  return {
    screen,
    onShare,
    rerender: (next: WhoIsHere) =>
      screen.rerender(<InviteCard whoIsHere={next} url={url} onShare={onShare} />),
  };
}

describe('InviteCard', () => {
  it("shows the room's code and shares the link while you're alone", async () => {
    const { screen, onShare } = await renderCard(justYou);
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
    const { screen, onShare, rerender } = await renderCard(justYou);
    await rerender(withBea);
    await expect
      .element(screen.getByRole('img', { name: 'QR code for the room link' }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: 'Share link' }))
      .not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Invite more of the table Show QR' }));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it.each([
    ['while the room opens', { status: 'opening' }],
    ['offline, when others were here', { status: 'offline', wereHere: [{ id: '1', name: 'Bea' }] }],
  ] as const)('stays folded %s', async (_case, whoIsHere) => {
    const { screen } = await renderCard(whoIsHere);
    await expect
      .element(screen.getByRole('button', { name: 'Invite more of the table Show QR' }))
      .toBeVisible();
  });

  it('shows the code offline, when nobody else was here', async () => {
    const { screen } = await renderCard({ status: 'offline', wereHere: [] });
    await expect
      .element(screen.getByRole('img', { name: 'QR code for the room link' }))
      .toBeVisible();
  });

  it('changes form at once with reduced motion', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { screen } = await renderCard(withBea);
    const row = screen.getByRole('button', { name: 'Invite more of the table Show QR' }).element();
    const fold = row.parentElement?.parentElement ?? row;
    expect(getComputedStyle(fold).transitionProperty).toBe('none');
  });
});
