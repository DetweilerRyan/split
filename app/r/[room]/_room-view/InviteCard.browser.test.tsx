import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { participantNamed } from '@/sync/receiptStore.testing';
import { qrSvgPath } from '@/utils/qr';
import { fakeScheduler } from '@/utils/scheduler.testing';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { unquoted } from '../../../packagedFonts';
import { RoomBar } from './_app-bar/RoomBar';
import { InviteCard } from './InviteCard';
import { renderCard, url } from './InviteCard.testing';

/** The card's name, as one button: its words. */
const card =
  'Splitting with the table? Tap for a bigger code to scan, or the link to send. split.example/r/trattori…';

/** The slim row's name, once the card is hidden: its words. */
const rowName = 'Invite the table Show QR';

const others = ['Bea', 'Carlo', 'Dana'].map((name, index) => ({ id: String(index + 1), name }));

/** The room's bar with `count` others here, and `card` under it, as the room lays them out. */
function roomTop(count: number, card: ReactNode) {
  return (
    <>
      <RoomBar
        you={participantNamed('Alexandria', 0)}
        whoIsHere={{ status: 'online', here: others.slice(0, count) }}
        tipAndRateOpen={false}
        onIdentity={vi.fn()}
        onTipAndRate={vi.fn()}
        onShare={vi.fn()}
        onDetails={vi.fn()}
        scheduler={fakeScheduler()}
        statusSettlesMs={2000}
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

  // The setup file loads the app's fonts (#422). Without them, every layout test below measures
  // whichever sans-serif the machine falls back to.
  it('sets its title in Plus Jakarta Sans, not a fallback', async () => {
    const { screen } = await renderCard();
    const title = screen.getByText('Splitting with the table?').element();
    const style = getComputedStyle(title);
    const [first, ...fallbacks] = style.fontFamily.split(',');
    expect(unquoted(first ?? '')).toBe('Plus Jakarta Sans');
    const faces = Array.from(document.fonts).filter(
      ({ family, weight }) =>
        unquoted(family) === 'Plus Jakarta Sans' && weight === style.fontWeight,
    );
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.map(({ status }) => status)).toStrictEqual(faces.map(() => 'loaded'));
    // The title's words, on one line, in its font stack and in the stack without Plus Jakarta Sans:
    // the two differ only if Plus Jakarta Sans is drawn.
    function widthIn(fontFamily: string) {
      const copy = document.createElement('span');
      copy.textContent = title.textContent;
      copy.style.font = style.font;
      copy.style.fontFamily = fontFamily;
      copy.style.whiteSpace = 'nowrap';
      document.body.append(copy);
      const { width } = copy.getBoundingClientRect();
      copy.remove();
      return width;
    }
    expect(widthIn(style.fontFamily)).not.toBe(widthIn(fallbacks.join(',')));
  });

  it("draws the room's link as its code", async () => {
    const { screen } = await renderCard();
    const drawing = screen.getByTestId('invite-qr').element().querySelector('path');
    expect(drawing?.getAttribute('d')).toBe(qrSvgPath(url).path);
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
    const long = linkHrefSchema.parse(
      'https://split-the-bill-with-everyone-at-the-table.example.com/r/3f9c2a1e7b6d4c0a',
    );
    const screen = await render(
      <div style={{ width: 320, paddingInline: 16 }}>
        <InviteCard url={long} onShare={vi.fn()} shortLinkKeeps={8} />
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

  it.each([320, 390, 430])(
    "lines the code's top up with the title, keeps the sentence close under it, runs them near the right edge, and keeps the × off the title, on a %ipx phone",
    async (phone) => {
      const screen = await render(
        <div style={{ width: phone, paddingInline: 16 }}>
          <InviteCard url={url} onShare={vi.fn()} shortLinkKeeps={8} />
        </div>,
      );
      const button = screen.getByRole('button', { name: card }).element().getBoundingClientRect();
      const code = screen.getByTestId('invite-qr-box').element().getBoundingClientRect();
      const words = screen.getByTestId('invite-text').element().getBoundingClientRect();
      const titleTop = screen.getByTestId('invite-title').element().getBoundingClientRect().top;
      const titleBottom = screen
        .getByTestId('invite-title')
        .element()
        .getBoundingClientRect().bottom;
      const sentenceBox = screen.getByTestId('invite-sentence').element().getBoundingClientRect();
      // The code lines up with the title's top. The title and sentence stay together, never running
      // below the code, and any space left falls under the sentence.
      expect(Math.abs(code.top - titleTop)).toBeLessThanOrEqual(2);
      expect(sentenceBox.bottom).toBeLessThanOrEqual(code.bottom + 1);
      expect(sentenceBox.top - titleBottom).toBeLessThanOrEqual(6);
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

  it.each([320, 390])(
    'runs the link across the card, with the chevron at its end and nothing overflowing, on a %ipx phone',
    async (phone) => {
      const screen = await render(
        <div style={{ width: phone, paddingInline: 16 }}>
          <InviteCard url={url} onShare={vi.fn()} shortLinkKeeps={8} />
        </div>,
      );
      const button = screen.getByRole('button', { name: card }).element();
      const content = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const left =
        content.left +
        Number.parseFloat(style.borderLeftWidth) +
        Number.parseFloat(style.paddingLeft);
      const right =
        content.right -
        Number.parseFloat(style.borderRightWidth) -
        Number.parseFloat(style.paddingRight);
      const row = screen.getByTestId('invite-link-row').element().getBoundingClientRect();
      const field = screen.getByTestId('invite-link').element().getBoundingClientRect();
      const chevron = screen.getByTestId('invite-chevron').element().getBoundingClientRect();
      expect(row.left).toBeCloseTo(left, 0);
      expect(row.right).toBeCloseTo(right, 0);
      expect(field.left).toBeCloseTo(left, 0);
      expect(chevron.right).toBeCloseTo(right, 0);
      expect(chevron.left).toBeGreaterThan(field.right);
      expect(button.scrollWidth).toBe(button.clientWidth);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    },
  );

  // The production link, shortened, needs about 210px in JetBrains Mono at 12px, measured in the
  // built Storybook: 20px more than the field has on a 320px phone, where it ends in the ellipsis,
  // and from about 340px it fits. The owner accepted that cut on #316, on 2026-12-10, keeping the
  // short link and its font size.
  it('shows the whole production link on a 390px phone', async () => {
    const screen = await render(
      <div style={{ width: 390, paddingInline: 16 }}>
        <InviteCard
          url={linkHrefSchema.parse('https://split.detweiler.me/r/3f9c2a1e7b6d4c0a9e8f')}
          onShare={vi.fn()}
          shortLinkKeeps={8}
        />
      </div>,
    );
    const link = screen.getByText('split.detweiler.me/r/3f9c2a1e…').element();
    expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  });

  it('cuts the production link with an ellipsis rather than overflow, on a 320px phone', async () => {
    const screen = await render(
      <div style={{ width: 320, paddingInline: 16 }}>
        <InviteCard
          url={linkHrefSchema.parse('https://split.detweiler.me/r/3f9c2a1e7b6d4c0a9e8f')}
          onShare={vi.fn()}
          shortLinkKeeps={8}
        />
      </div>,
    );
    const link = screen.getByText('split.detweiler.me/r/3f9c2a1e…').element();
    const field = screen.getByTestId('invite-link').element().getBoundingClientRect();
    expect(getComputedStyle(link).textOverflow).toBe('ellipsis');
    expect(link.scrollWidth).toBeGreaterThan(link.clientWidth);
    expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(field.right);
  });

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
    const card = <InviteCard url={url} onShare={vi.fn()} shortLinkKeeps={8} />;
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
});
