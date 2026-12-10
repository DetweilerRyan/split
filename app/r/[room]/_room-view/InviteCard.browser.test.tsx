import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ReactNode } from 'react';
import { participantNamed } from '@/sync/receiptStore.testing';
import { RoomBar } from './_app-bar/RoomBar';
import { InviteCard } from './InviteCard';

const url = 'https://split.example/r/trattoria-luigi-7f3k';

/** The card's name, as one button: its words. */
const card =
  'Splitting with the table? Tap for a bigger code to scan, or the link to send. split.example/r/trattori…';

/** The slim row's name, once the card is hidden: its words. */
const rowName = 'Invite the table Show QR';

async function renderCard() {
  const onShare = vi.fn();
  const screen = await render(<InviteCard url={url} onShare={onShare} />);
  return { screen, onShare };
}

const others = ['Bea', 'Carlo', 'Dana'].map((name, index) => ({ id: String(index + 1), name }));

/** The room's bar with `count` others here, and `card` under it, as the room lays them out. */
function roomTop(count: number, card: ReactNode) {
  return (
    <>
      <RoomBar
        you={participantNamed('Alexandria', 0)}
        whoIsHere={{ status: 'online', here: others.slice(0, count) }}
        editing={false}
        onIdentity={vi.fn()}
        onEdit={vi.fn()}
        onShare={vi.fn()}
        onDetails={vi.fn()}
      />
      {card}
    </>
  );
}

describe('InviteCard', () => {
  it('is one button, besides its ×, that says what it opens', async () => {
    const { screen } = await renderCard();
    await expect
      .element(screen.getByRole('button', { name: card, exact: true }))
      .toHaveTextContent(
        'Splitting with the table?Tap for a bigger code to scan, or the link to send.split.example/r/trattori…',
      );
    await expect.element(screen.getByRole('button', { name: 'Hide invite' })).toBeVisible();
    await expect.element(screen.getByTestId('invite-qr')).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: 'Share link' }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: rowName, exact: true }))
      .not.toBeInTheDocument();
    const hide = screen.getByRole('button', { name: 'Hide invite' }).element();
    expect(screen.getByRole('button', { name: card, exact: true }).element().contains(hide)).toBe(
      false,
    );
  });

  it.each([
    ['its words', 'Splitting with the table?'],
    ['its link', 'split.example/r/trattori…'],
    ['its code', null],
  ] as const)('opens sharing when you tap %s', async (_part, text) => {
    const { screen, onShare } = await renderCard();
    await userEvent.click(text === null ? screen.getByTestId('invite-qr') : screen.getByText(text));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('opens sharing with Enter or Space, and reaches the × with Tab', async () => {
    const { screen, onShare } = await renderCard();
    await userEvent.keyboard('{Tab}');
    await expect.element(screen.getByRole('button', { name: card, exact: true })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onShare).toHaveBeenCalledTimes(2);
    await userEvent.keyboard('{Tab}');
    await expect.element(screen.getByRole('button', { name: 'Hide invite' })).toHaveFocus();
  });

  it('fits its link in the card on a 320px phone, cutting a long one with an ellipsis', async () => {
    const long = 'https://split-the-bill-with-everyone-at-the-table.example.com/r/3f9c2a1e7b6d4c0a';
    const screen = await render(
      <div style={{ width: 320, paddingInline: 16 }}>
        <InviteCard url={long} onShare={vi.fn()} />
      </div>,
    );
    const button = screen.getByRole('button', { name: /^Splitting with the table\?/u }).element();
    const link = screen.getByText(
      'split-the-bill-with-everyone-at-the-table.example.com/r/3f9c2a1e…',
    );
    expect(button.getBoundingClientRect().width).toBe(288);
    expect(button.scrollWidth).toBe(button.clientWidth);
    const field = link.element().getBoundingClientRect();
    expect(field.right).toBeLessThanOrEqual(button.getBoundingClientRect().right);
    expect(getComputedStyle(link.element()).textOverflow).toBe('ellipsis');
    expect(link.element().scrollWidth).toBeGreaterThan(link.element().clientWidth);
  });

  it.each([320, 390])(
    'lines the code up with the words, runs them near the right edge, and keeps the × off the title, on a %ipx phone',
    async (phone) => {
      const screen = await render(
        <div style={{ width: phone, paddingInline: 16 }}>
          <InviteCard url={url} onShare={vi.fn()} />
        </div>,
      );
      const button = screen.getByRole('button', { name: card }).element().getBoundingClientRect();
      const code = screen.getByTestId('invite-qr-box').element().getBoundingClientRect();
      const words = screen.getByTestId('invite-text').element().getBoundingClientRect();
      expect(Math.abs(code.top - words.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(code.bottom - words.bottom)).toBeLessThanOrEqual(2);
      expect(code.width).toBe(code.height);
      // The words stop at the card's padding, at least 12px from its edge but no more than 16.
      expect(button.right - words.right).toBeGreaterThanOrEqual(12);
      expect(button.right - words.right).toBeLessThanOrEqual(16);
      const close = screen
        .getByRole('button', { name: 'Hide invite' })
        .element()
        .getBoundingClientRect();
      // However the title wraps, its lines stop short of the ×, and the lines below run past it.
      const title = screen.getByText('Splitting with the table?').element();
      const titleBox = title.getBoundingClientRect();
      const titleEnd = titleBox.right - Number.parseFloat(getComputedStyle(title).paddingRight);
      expect(titleEnd).toBeLessThanOrEqual(close.left);
      const sentence = screen
        .getByText(/^Tap for a bigger code/u)
        .element()
        .getBoundingClientRect();
      expect(close.bottom).toBeLessThanOrEqual(sentence.top);
      expect(words.right).toBeGreaterThan(close.left);
    },
  );

  it('gives the × a touch target of at least 32px', async () => {
    const { screen } = await renderCard();
    const box = screen
      .getByRole('button', { name: 'Hide invite' })
      .element()
      .getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(32);
    expect(box.height).toBeGreaterThanOrEqual(32);
  });

  it('shrinks to a row with the ×, focusing the row, and opens again from it, focusing the ×', async () => {
    const { screen, onShare } = await renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Hide invite' }));
    const row = screen.getByRole('button', { name: rowName, exact: true });
    await expect.element(row).toHaveFocus();
    await expect.element(screen.getByText('Invite the table')).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: card, exact: true }))
      .not.toBeInTheDocument();

    await userEvent.click(row);
    await expect.element(screen.getByRole('button', { name: 'Hide invite' })).toHaveFocus();
    await expect.element(screen.getByRole('button', { name: card, exact: true })).toBeVisible();
    expect(onShare).not.toHaveBeenCalled();
  });

  it('moves no focus as it first shows', async () => {
    await renderCard();
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps its height and place as 0, 1 and then 3 others join the room', async () => {
    const card = <InviteCard url={url} onShare={vi.fn()} />;
    const screen = await render(roomTop(0, card));
    const section = screen.getByRole('region', { name: 'Invite the table' }).element();
    function box() {
      const { top, height } = section.getBoundingClientRect();
      return { top, height };
    }
    const first = box();
    await screen.rerender(roomTop(1, card));
    expect(box()).toStrictEqual(first);
    await screen.rerender(roomTop(3, card));
    expect(box()).toStrictEqual(first);
  });

  it('animates the change, and changes at once with reduced motion', async () => {
    const { screen } = await renderCard();
    const form = screen
      .getByRole('button', { name: 'Hide invite' })
      .element()
      .closest('.duration-300');
    expect(getComputedStyle(form ?? document.body).transitionDuration).toBe('0.3s');

    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    expect(getComputedStyle(form ?? document.body).transitionProperty).toBe('none');
  });
});
