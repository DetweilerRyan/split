import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { roomMetaSchema } from '@/domain/receipt/roomSnapshot';

import { ReceiptHeading } from './ReceiptHeading';
import { fakeViewerLocale } from './viewerLocale.testing';

/** The purchase time the room reads from `stored`, the text it stores. */
function purchasedAt(stored: string) {
  return roomMetaSchema.parse({ purchasedAt: stored }).purchasedAt;
}

const luigi = {
  title: 'Trattoria Luigi del Porto Vecchio',
  mealType: 'Late dinner',
  purchasedAt: purchasedAt('2026-03-06T21:45'),
  address: '12 Harbour Street, Porto Vecchio',
} as const;

async function renderHeading(
  props: Partial<Parameters<typeof ReceiptHeading>[0]> = {},
  locale = 'en-US',
) {
  const onDetails = vi.fn();
  const screen = await render(<ReceiptHeading {...luigi} onDetails={onDetails} {...props} />, {
    wrapper: fakeViewerLocale({ locale }).wrapper,
  });
  return { screen, onDetails };
}

describe('ReceiptHeading', () => {
  it('takes focus as it shows when asked to, as once you join', async () => {
    const { screen } = await renderHeading({ focusOnShow: true });
    await expect.element(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('leaves focus where it is as it shows otherwise, and once it is up', async () => {
    const { screen } = await renderHeading();
    const heading = screen.getByRole('heading', { level: 1 });
    await expect.element(heading).not.toHaveFocus();
    await screen.rerender(<ReceiptHeading {...luigi} onDetails={vi.fn()} focusOnShow />);
    await expect.element(heading).not.toHaveFocus();
  });

  it('titles the room by the meal and the restaurant, as one heading', async () => {
    const { screen } = await renderHeading();
    await expect
      .element(screen.getByRole('heading', { level: 1 }))
      .toHaveAccessibleName('Late dinner at Trattoria Luigi del Porto Vecchio');
  });

  it('titles the room by the restaurant alone when the receipt has no meal', async () => {
    const { screen } = await renderHeading({ mealType: '' });
    await expect
      .element(screen.getByRole('heading', { level: 1 }))
      .toHaveAccessibleName('Trattoria Luigi del Porto Vecchio');
  });

  it('says when it was, with the weekday and month spelled out, and where', async () => {
    const { screen } = await renderHeading();
    // ICU writes the space before PM as a narrow no-break space in some versions.
    await expect.element(screen.getByText(/^Friday, March 6 · 9:45\sPM$/)).toBeVisible();
    await expect.element(screen.getByText('12 Harbour Street, Porto Vecchio')).toBeVisible();
  });

  it("writes the date in the viewer's locale", async () => {
    const { screen } = await renderHeading({}, 'de-DE');
    await expect
      .element(screen.getByText('Freitag, 6. März · 21:45', { exact: true }))
      .toBeVisible();
  });

  it('shows only the date when the receipt has no time', async () => {
    const { screen } = await renderHeading({ purchasedAt: purchasedAt('2026-03-06') });
    await expect.element(screen.getByText('Friday, March 6', { exact: true })).toBeVisible();
  });

  it('leaves out the date and the address when the receipt has neither', async () => {
    const { screen } = await renderHeading({ purchasedAt: purchasedAt(''), address: '' });
    await expect.element(screen.getByText(/March/)).not.toBeInTheDocument();
    await expect.element(screen.getByText(/Harbour/)).not.toBeInTheDocument();
  });

  it('shows a date that is not one as written, saying it can’t be read', async () => {
    const { screen } = await renderHeading({ purchasedAt: purchasedAt('last Friday') });
    await expect.element(screen.getByText(/^last Friday/)).toBeVisible();
    await expect.element(screen.getByText("Can't read this date")).toBeVisible();
  });

  it('fits the title, the date and the address on a 320px phone, and opens the details there', async () => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(320, 568);
    onTestFinished(() => page.viewport(innerWidth, innerHeight));
    const { screen, onDetails } = await renderHeading();
    const date = screen.getByText(/^Friday, March 6 · 9:45\sPM$/);
    await expect.element(date).toBeVisible();
    for (const part of [
      screen.getByRole('region'),
      screen.getByRole('heading', { level: 1 }),
      date,
      screen.getByText('12 Harbour Street, Porto Vecchio'),
    ]) {
      const element = part.element();
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(320);
    }
    const root = document.documentElement;
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    await userEvent.click(screen.getByRole('button', { name: 'Phone, website and directions' }));
    expect(onDetails).toHaveBeenCalledOnce();
  });

  it("opens the restaurant's details", async () => {
    const { screen, onDetails } = await renderHeading();
    await userEvent.click(screen.getByRole('button', { name: 'Phone, website and directions' }));
    expect(onDetails).toHaveBeenCalledOnce();
  });
});
