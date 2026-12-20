import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { type Locator, page, userEvent } from 'vitest/browser';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { type ReceiptItem, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { fakeViewerLocale } from '../viewerLocale.testing';
import { ItemRow } from './ItemRow';

/** An item's price as the room reads it from what's stored: a number, or text a peer wrote. */
function price(stored: number | string) {
  return parsedFieldGenericSchema(amountSchema(defaultCurrencyCode)).parse(stored);
}

const euro = currencyCodeSchema.decode('EUR');
const yen = currencyCodeSchema.decode('JPY');
const alex = { id: personIdFor('alex'), name: 'Alex', number: null, colorIdx: 0 } as const;
const sam = { id: personIdFor('sam'), name: 'Sam', number: null, colorIdx: 1 } as const;
const kim = { id: personIdFor('kim'), name: 'Kim', number: null, colorIdx: 2 } as const;

const tortilla: ReceiptItem = {
  id: itemIdSchema.parse('item-0'),
  name: 'Tortilla',
  en: '',
  eur: price(12),
  claims: {},
};

/**
 * How many lines `text` spans where `locator`'s element shows it: 1 when it isn't broken. It
 * measures the line boxes of the text node that holds it.
 */
function linesSpannedBy(locator: Locator, text: string): number {
  const walker = document.createTreeWalker(locator.element(), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const start = node.textContent?.indexOf(text) ?? -1;
    if (start === -1) continue;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + text.length);
    const tops = [...range.getClientRects()]
      .filter(({ width }) => width > 0)
      .map(({ top }) => Math.round(top));
    return new Set(tops).size;
  }
  throw new Error(`No text node holds "${text}"`);
}

/** Shows the page on a screen `width` pixels wide until the test finishes. */
async function viewAt(width: number) {
  const { innerWidth, innerHeight } = window;
  await page.viewport(width, 700);
  onTestFinished(() => page.viewport(innerWidth, innerHeight));
}

async function renderRow(props: Partial<Parameters<typeof ItemRow>[0]> = {}) {
  const handlers = { onClaim: vi.fn(), onClaimAll: vi.fn() };
  const screen = await render(
    <ItemRow
      item={tortilla}
      shares={[]}
      participants={[alex, sam]}
      activeId={alex.id}
      currency={euro}
      {...handlers}
      {...props}
    />,
    { wrapper: fakeViewerLocale().wrapper },
  );
  return { screen, ...handlers };
}

describe('ItemRow', () => {
  it('shows the item, its price, and that nobody has claimed it', async () => {
    const { screen } = await renderRow();
    await expect
      .element(screen.getByRole('button', { name: 'Tortilla', exact: true }))
      .toBeVisible();
    await expect.element(screen.getByText('€12.00')).toBeVisible();
    await expect.element(screen.getByText('Unclaimed')).toBeVisible();
  });

  it('shows a price that isn’t an amount as written, and says it can’t be read', async () => {
    const { screen } = await renderRow({ item: { ...tortilla, eur: price('12,50') } });
    const written = screen.getByText(/^12,50/);
    await expect.element(written).toHaveTextContent("12,50 Can't read this amount");
    await expect.element(written.getByText("Can't read this amount")).toBeVisible();
  });

  it.each([320, 390])(
    'wraps a price that isn’t an amount between its words on a %ipx screen',
    async (width) => {
      await viewAt(width);
      const written = 'two euros fifty per person';
      const { screen } = await renderRow({ item: { ...tortilla, eur: price(written) } });
      const shown = screen.getByText(/^two euros/);
      await expect.element(shown).toBeVisible();
      for (const word of [...written.split(' '), "Can't", 'read', 'this', 'amount']) {
        expect(linesSpannedBy(shown, word), word).toBe(1);
      }
    },
  );

  it.each([320, 390])(
    'keeps a long unbroken price that isn’t an amount inside a %ipx screen',
    async (width) => {
      await viewAt(width);
      const { screen } = await renderRow({
        item: { ...tortilla, eur: price('€12,50perpersonincludingtheservicecharge') },
      });
      const shown = screen.getByText(/^€12,50perperson/);
      await expect.element(shown).toBeVisible();
      const root = screen.container.ownerDocument.documentElement;
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
      expect(shown.element().getBoundingClientRect().right).toBeLessThanOrEqual(width);
    },
  );

  it('shows the English name under the item’s own', async () => {
    const { screen } = await renderRow({ item: { ...tortilla, en: 'Potato omelette' } });
    await expect
      .element(screen.getByRole('button', { name: 'Tortilla Potato omelette', exact: true }))
      .toBeVisible();
  });

  it('claims the item for you when you tap it', async () => {
    const { screen, onClaim } = await renderRow({ activeId: sam.id });
    await userEvent.click(screen.getByRole('button', { name: 'Tortilla', exact: true }));
    expect(onClaim).toHaveBeenCalledExactlyOnceWith('item-0', sam.id);
  });

  it('shows the item as pressed while you have a share of it', async () => {
    const { screen } = await renderRow({ shares: [{ participant: alex, minor: 1200 }] });
    await expect
      .element(screen.getByRole('button', { name: 'Tortilla', exact: true, pressed: true }))
      .toBeVisible();
  });

  it('shows the item as not pressed while only others have a share of it', async () => {
    const { screen } = await renderRow({ shares: [{ participant: sam, minor: 1200 }] });
    await expect
      .element(screen.getByRole('button', { name: 'Tortilla', exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
  });

  it('claims the item for the person whose name you tap', async () => {
    const { screen, onClaim } = await renderRow();
    await userEvent.click(screen.getByRole('button', { name: 'Sam', exact: true }));
    expect(onClaim).toHaveBeenCalledExactlyOnceWith('item-0', sam.id);
  });

  it('says one person has it alone', async () => {
    const { screen } = await renderRow({ shares: [{ participant: alex, minor: 1200 }] });
    await expect.element(screen.getByText('Solo')).toBeVisible();
  });

  it('says what each person pays when several share it equally', async () => {
    const { screen } = await renderRow({
      shares: [
        { participant: alex, minor: 600 },
        { participant: sam, minor: 600 },
      ],
    });
    await expect.element(screen.getByText('€6.00 each')).toBeVisible();
  });

  it('says each person’s exact share, in order, when it doesn’t divide evenly', async () => {
    const { screen } = await renderRow({
      item: { ...tortilla, eur: price(10) },
      participants: [alex, sam, kim],
      shares: [
        { participant: alex, minor: 333 },
        { participant: sam, minor: 334 },
        { participant: kim, minor: 333 },
      ],
    });
    await expect
      .element(screen.getByText('Alex €3.33 · Sam €3.34 · Kim €3.33', { exact: true }))
      .toBeVisible();
  });

  it('says what each person pays in the receipt’s currency', async () => {
    const { screen } = await renderRow({
      currency: yen,
      shares: [
        { participant: alex, minor: 600 },
        { participant: sam, minor: 600 },
      ],
    });
    await expect.element(screen.getByText('¥600 each')).toBeVisible();
  });

  it('goes by the shares it’s given, not by the claims on the item', async () => {
    const { screen } = await renderRow({
      item: { ...tortilla, claims: { [alex.id]: true, [sam.id]: true } },
      shares: [],
    });
    await expect.element(screen.getByText('Unclaimed')).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: 'All', exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
    await expect
      .element(screen.getByRole('button', { name: 'Alex', exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
  });

  it('marks the people whose shares it shows as pressed', async () => {
    const { screen } = await renderRow({ shares: [{ participant: alex, minor: 1200 }] });
    await expect
      .element(screen.getByRole('button', { name: 'Alex', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'Sam', exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
  });

  it('claims it for everyone from All when someone hasn’t claimed it', async () => {
    const { screen, onClaimAll } = await renderRow({
      shares: [{ participant: alex, minor: 1200 }],
    });
    await userEvent.click(screen.getByRole('button', { name: 'All', exact: true }));
    expect(onClaimAll).toHaveBeenCalledExactlyOnceWith('item-0', [alex, sam], true);
  });

  it('unclaims it for everyone from All when everyone has claimed it', async () => {
    const { screen, onClaimAll } = await renderRow({
      shares: [
        { participant: alex, minor: 600 },
        { participant: sam, minor: 600 },
      ],
    });
    const all = screen.getByRole('button', { name: 'All', exact: true });
    await expect.element(all).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(all);
    expect(onClaimAll).toHaveBeenCalledExactlyOnceWith('item-0', [alex, sam], false);
  });

  it('doesn’t show All as done when nobody is on the bill', async () => {
    const { screen, onClaimAll } = await renderRow({ participants: [] });
    const all = screen.getByRole('button', { name: 'All', exact: true });
    await expect.element(all).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(all);
    expect(onClaimAll).toHaveBeenCalledExactlyOnceWith('item-0', [], true);
  });
});
