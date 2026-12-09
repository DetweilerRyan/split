import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { participantIdSchema, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { AppBar } from './AppBar';
import { fakeViewerLocale } from '../viewerLocale.testing';

const alex = { id: participantIdSchema.parse('p-alex'), name: 'Alex', colorIdx: 0 } as const;

/** The purchase time the room reads from `stored`, the text it stores. */
function purchasedAt(stored: string) {
  return roomMetaSchema.parse({ purchasedAt: stored }).purchasedAt;
}

const enzo = {
  title: 'Trattoria Da Enzo',
  purchasedAt: purchasedAt('2026-03-06T19:30'),
  mealType: 'Dinner',
  connection: { status: 'connected' },
  peers: [{ id: 'peer-1', name: 'Alex' }],
} as const;

async function renderBar(props: Partial<Parameters<typeof AppBar>[0]> = {}, locale = 'en-US') {
  const handlers = { onDetails: vi.fn(), onIdentity: vi.fn(), onEdit: vi.fn(), onShare: vi.fn() };
  const screen = await render(
    <AppBar {...enzo} you={null} editing={false} {...handlers} {...props} />,
    { wrapper: fakeViewerLocale({ locale }).wrapper },
  );
  return { screen, banner: screen.getByRole('banner'), ...handlers };
}

describe('AppBar', () => {
  it('names the receipt, when it was and the meal, and opens its details', async () => {
    const { banner, onDetails } = await renderBar();
    // Named by what it shows, then what it opens, so its visible label is part of its name.
    const details = banner.getByRole('button', { name: /\(restaurant details\)$/ });
    await expect
      .element(details)
      .toHaveAccessibleName(
        /^Trattoria Da Enzo Fri, Mar 6, 2026 · 7:30\sPM Dinner \(restaurant details\)$/,
      );
    await expect.element(details.getByText('T', { exact: true })).toBeVisible();
    await expect.element(details.getByText(/^Fri, Mar 6, 2026 · 7:30\sPM$/)).toBeVisible();
    await expect.element(details.getByText('Dinner')).toBeVisible();
    await userEvent.click(details);
    expect(onDetails).toHaveBeenCalledOnce();
  });

  it("writes when it was in the viewer's locale", async () => {
    const { banner } = await renderBar({}, 'de-DE');
    await expect
      .element(banner.getByText('Fr., 6. März 2026 · 19:30', { exact: true }))
      .toBeVisible();
  });

  it('shows only the day when the receipt has no time', async () => {
    const { banner } = await renderBar({ purchasedAt: purchasedAt('2026-03-06') });
    await expect.element(banner.getByText('Fri, Mar 6, 2026', { exact: true })).toBeVisible();
  });

  it('says the date is missing, and shows no meal, when the receipt has neither', async () => {
    const { banner } = await renderBar({ purchasedAt: purchasedAt(''), mealType: '' });
    await expect.element(banner.getByText('Date not on receipt')).toBeVisible();
    await expect.element(banner.getByText('Dinner')).not.toBeInTheDocument();
  });

  it('shows a purchase time that is not a date as written, with no note', async () => {
    const { banner } = await renderBar({ purchasedAt: purchasedAt('last Friday') });
    await expect.element(banner.getByText('last Friday', { exact: true })).toBeVisible();
    await expect.element(banner.getByText('Date not on receipt')).not.toBeInTheDocument();
    await expect.element(banner.getByText(/^Can't read this/)).not.toBeInTheDocument();
  });

  it('shows a placeholder initial for an untitled receipt', async () => {
    const { banner } = await renderBar({ title: '  ' });
    await expect.element(banner.getByText('¤', { exact: true })).toBeVisible();
  });

  it('asks who you are until you pick, then shows your name', async () => {
    const { banner, onIdentity } = await renderBar();
    await userEvent.click(banner.getByRole('button', { name: 'Who are you?' }));
    expect(onIdentity).toHaveBeenCalledOnce();
    const picked = await renderBar({ you: alex });
    await expect
      .element(picked.banner.getByRole('button', { name: 'Alex', exact: true }))
      .toBeVisible();
  });

  it.each([320, 390])(
    'fits a long name on a %ipx screen, beside the receipt and before Share',
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 700);
      try {
        const name = 'Maximiliana Konstantinopoulou';
        const { screen, banner } = await renderBar({
          title: 'Ristorante Pizzeria Al Vecchio Mulino di San Giovanni in Persiceto',
          mealType: 'Late dinner with the whole extended family after the wedding',
          you: { ...alex, name },
        });
        // Its name is the whole name, though the button shows only the start of it.
        const identity = banner.getByRole('button', { name, exact: true });
        await expect.element(identity).toBeVisible();
        const root = screen.container.ownerDocument.documentElement;
        expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
        const share = banner.getByRole('button', { name: 'Share' }).element();
        expect(share.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
        expect(share.getBoundingClientRect().right).toBeLessThanOrEqual(width);
        // The receipt's initial, title, date and meal sit left of the name's button, uncovered.
        const nameLeft = identity.element().getBoundingClientRect().left;
        const receipt = [
          banner.getByText('R', { exact: true }),
          banner.getByText(/^Ristorante Pizzeria/),
          banner.getByText(/^Fri, Mar 6, 2026/),
          banner.getByText(/^Late dinner/),
        ];
        for (const part of receipt) {
          await expect.element(part).toBeVisible();
          expect(part.element().getBoundingClientRect().right).toBeLessThanOrEqual(nameLeft);
        }
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );

  it('shows "Who are you?" whole on a 320px screen', async () => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(320, 700);
    try {
      const { banner } = await renderBar();
      const label = banner.getByText('Who are you?', { exact: true });
      await expect.element(label).toBeVisible();
      // Compared with its own width, not a fixed one, so it holds in whichever font loads.
      const { scrollWidth, clientWidth } = label.element();
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  });

  it('offers to edit the receipt, or to finish while editing', async () => {
    const { banner, onEdit } = await renderBar();
    await userEvent.click(banner.getByRole('button', { name: 'Edit receipt' }));
    expect(onEdit).toHaveBeenCalledOnce();
    const editing = await renderBar({ editing: true });
    await expect
      .element(editing.banner.getByRole('button', { name: 'Done editing receipt' }))
      .toBeVisible();
  });

  it('shares the room', async () => {
    const { banner, onShare } = await renderBar();
    await userEvent.click(banner.getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('says how the room is connected and how many people are online', async () => {
    const { banner } = await renderBar({
      connection: { status: 'reconnecting' },
    });
    await expect
      .element(banner.getByRole('status'))
      .toHaveAccessibleName('Liveblocks reconnecting, 1 connections online');
  });

  it('sits where its caller places it, keeping its own look', async () => {
    const { banner } = await renderBar({ className: 'sticky top-0' });
    await expect.element(banner).toHaveStyle({ position: 'sticky', borderBottomWidth: '1px' });
  });

  it("lets its caller's classes win over its own", async () => {
    // The stylesheet puts `bg-slate-50` before the bar's own `bg-white/95`, so it wins only if
    // the bar drops its own background for the caller's.
    // The expected colour comes from an element with only the caller's class, since the browser
    // gives Tailwind's colours in its own notation, such as OKLCH.
    const reference = await render(<p className="bg-slate-50">The caller's background</p>);
    const { backgroundColor } = getComputedStyle(
      reference.getByText("The caller's background").element(),
    );
    const { banner } = await renderBar({ className: 'bg-slate-50' });
    await expect.element(banner).toHaveStyle({ backgroundColor });
  });
});
