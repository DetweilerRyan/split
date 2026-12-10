import { fakePageHide } from '../pageHide.testing';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { type ReceiptItem, itemIdSchema, participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { ItemRow } from './ItemRow';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import { fakeViewerLocale } from '../viewerLocale.testing';

/** An item's price as the room reads it from what's stored: a number, or text a peer wrote. */
function price(stored: number | string) {
  return parsedFieldGenericSchema(amountSchema(defaultCurrencyCode)).parse(stored);
}

const euro = currencyCodeSchema.decode('EUR');
const yen = currencyCodeSchema.decode('JPY');
const alex = { id: participantIdSchema.parse('p-alex'), name: 'Alex', colorIdx: 0 } as const;
const sam = { id: participantIdSchema.parse('p-sam'), name: 'Sam', colorIdx: 1 } as const;
const kim = { id: participantIdSchema.parse('p-kim'), name: 'Kim', colorIdx: 2 } as const;

const tortilla: ReceiptItem = {
  id: itemIdSchema.parse('item-0'),
  name: 'Tortilla',
  en: '',
  eur: price(12),
  order: 0,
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
  const handlers = { onClaim: vi.fn(), onClaimAll: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn() };
  const screen = await render(
    <ItemRow
      item={tortilla}
      shares={[]}
      participants={[alex, sam]}
      activeId={alex.id}
      editing={false}
      currency={euro}
      {...handlers}
      {...props}
    />,
    { wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper },
  );
  return { screen, ...handlers };
}

describe('ItemRow', () => {
  describe('when claiming', () => {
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
      expect(onClaim).toHaveBeenCalledExactlyOnceWith('item-0', 'p-sam');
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

    it('shows the item as not pressed, and unavailable, before you choose who you are', async () => {
      const { screen } = await renderRow({
        activeId: null,
        shares: [{ participant: sam, minor: 1200 }],
      });
      const claim = screen.getByRole('button', { name: 'Tortilla', exact: true });
      await expect.element(claim).toHaveAttribute('aria-pressed', 'false');
      await expect.element(claim).toHaveAttribute('aria-disabled', 'true');
    });

    it('keeps the item reachable by keyboard before you choose who you are', async () => {
      const { screen } = await renderRow({ activeId: null });
      await userEvent.tab();
      await expect
        .element(screen.getByRole('button', { name: 'Tortilla', exact: true }))
        .toHaveFocus();
    });

    it('offers the item to claim once you’ve chosen who you are', async () => {
      const { screen } = await renderRow();
      await expect
        .element(screen.getByRole('button', { name: 'Tortilla', exact: true }))
        .toHaveAttribute('aria-disabled', 'false');
    });

    it('claims nothing when you tap the item before choosing who you are', async () => {
      const { screen, onClaim } = await renderRow({ activeId: null });
      // It's aria-disabled, which Playwright won't click unless forced; a person still can.
      await userEvent.click(screen.getByRole('button', { name: 'Tortilla', exact: true }), {
        force: true,
      });
      expect(onClaim).not.toHaveBeenCalled();
    });

    it('claims the item for the person whose name you tap', async () => {
      const { screen, onClaim } = await renderRow();
      await userEvent.click(screen.getByRole('button', { name: 'Sam', exact: true }));
      expect(onClaim).toHaveBeenCalledExactlyOnceWith('item-0', 'p-sam');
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
      const { screen, onClaimAll } = await renderRow({ participants: [], activeId: null });
      const all = screen.getByRole('button', { name: 'All', exact: true });
      await expect.element(all).toHaveAttribute('aria-pressed', 'false');
      await userEvent.click(all);
      expect(onClaimAll).toHaveBeenCalledExactlyOnceWith('item-0', [], true);
    });

    it('offers no fields to edit', async () => {
      const { screen } = await renderRow();
      await expect.element(screen.getByText('Unclaimed')).toBeVisible();
      await expect
        .element(screen.getByRole('textbox', { name: 'Item name' }))
        .not.toBeInTheDocument();
    });
  });

  describe('when editing', () => {
    const coffee: ReceiptItem = {
      ...tortilla,
      name: 'Café',
      en: 'Coffee',
      eur: price(2.5),
    };

    it('fills each field with the item’s details', async () => {
      const { screen } = await renderRow({ editing: true, item: coffee });
      await expect.element(screen.getByRole('textbox', { name: 'Item name' })).toHaveValue('Café');
      await expect
        .element(screen.getByRole('textbox', { name: 'English name' }))
        .toHaveValue('Coffee');
      await expect
        .element(screen.getByRole('textbox', { name: 'Price in EUR' }))
        .toHaveValue('2.50');
      await expect
        .element(screen.getByRole('button', { name: 'Tortilla', exact: true }))
        .not.toBeInTheDocument();
    });

    it('leaves the price field blank when the price isn’t an amount', async () => {
      const { screen } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price('2,50') },
      });
      await expect.element(screen.getByRole('textbox', { name: 'Price in EUR' })).toHaveValue('');
    });

    it('shows a price that isn’t an amount under its field, which it describes', async () => {
      const { screen } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price('2,50') },
      });
      await expect
        .element(screen.getByRole('textbox', { name: 'Price in EUR' }))
        .toHaveAccessibleDescription("2,50 Can't read this amount");
    });

    it('wraps a price that isn’t an amount between its words, under its field, on a 320px screen', async () => {
      await viewAt(320);
      const written = 'two euros fifty per person with bread and service for the whole table';
      const { screen } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price(written) },
      });
      // The price as written and its note, which sit together under the field.
      const shown = screen.getByText(/^two euros.*amount$/);
      await expect.element(shown).toBeVisible();
      for (const word of [...written.split(' '), "Can't", 'read', 'this', 'amount']) {
        expect(linesSpannedBy(shown, word), word).toBe(1);
      }
    });

    it('keeps a long unbroken price that isn’t an amount, under its field, inside a 320px screen', async () => {
      await viewAt(320);
      const { screen } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price('€2,50perpersonincludingbreadandtheservicecharge') },
      });
      const shown = screen.getByText(/^€2,50perperson/);
      await expect.element(shown).toBeVisible();
      const root = screen.container.ownerDocument.documentElement;
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
      expect(shown.element().getBoundingClientRect().right).toBeLessThanOrEqual(320);
    });

    it('keeps a price that isn’t an amount when you leave its blank field', async () => {
      const { screen, onUpdate } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price('2,50') },
      });
      await userEvent.click(screen.getByRole('textbox', { name: 'Price in EUR' }));
      await userEvent.tab();
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it('saves a price you type over one that isn’t an amount', async () => {
      const { screen, onUpdate } = await renderRow({
        editing: true,
        item: { ...coffee, eur: price('2,50') },
      });
      await userEvent.fill(screen.getByRole('textbox', { name: 'Price in EUR' }), '2.5');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'eur', 2.5);
    });

    it('saves the name you type when you leave the field', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      await userEvent.fill(screen.getByRole('textbox', { name: 'Item name' }), 'Cortado');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'name', 'Cortado');
    });

    it('saves the English name you type when you leave the field', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      await userEvent.fill(screen.getByRole('textbox', { name: 'English name' }), 'Small coffee');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'en', 'Small coffee');
    });

    it('saves the price you type as a number when you leave the field', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      await userEvent.fill(screen.getByRole('textbox', { name: 'Price in EUR' }), '3.2');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'eur', 3.2);
    });

    it('saves a cleared price as zero', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      await userEvent.clear(screen.getByRole('textbox', { name: 'Price in EUR' }));
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'eur', 0);
    });

    it('saves a price typed with a decimal comma as its number', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      await userEvent.fill(screen.getByRole('textbox', { name: 'Price in EUR' }), '3,20');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-0', 'eur', 3.2);
    });

    it('keeps a price that isn’t a number in its field, says so, and saves nothing', async () => {
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      const field = screen.getByRole('textbox', { name: 'Price in EUR' });
      await userEvent.fill(field, 'three');
      await userEvent.tab();
      await expect.element(field).toHaveValue('three');
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect.element(field).toHaveAccessibleDescription('Type a number, such as 12.50.');
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it('keeps a price past the limit in its field, names the limit, and saves nothing', async () => {
      const limit = 'Type an amount between -100 billion and 100 billion.';
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee });
      const field = screen.getByRole('textbox', { name: 'Price in EUR' });
      await userEvent.fill(field, '-100000000000,01');
      await userEvent.tab();
      await expect.element(field).toHaveValue('-100000000000,01');
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect.element(field).toHaveAccessibleDescription(limit);
      await expect.element(screen.getByText(limit)).toBeVisible();
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it("saves a price at the limit of the receipt's currency, and refuses one past it", async () => {
      const limit = 'Type an amount between -10 trillion and 10 trillion.';
      const { screen, onUpdate } = await renderRow({ editing: true, item: coffee, currency: yen });
      const field = screen.getByRole('textbox', { name: 'Price in JPY' });
      await userEvent.fill(field, '10000000000000');
      await userEvent.tab();
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith(coffee.id, 'eur', 10_000_000_000_000);
      await userEvent.fill(field, '10000000000001');
      await userEvent.tab();
      await expect.element(field).toHaveAccessibleDescription(limit);
      expect(onUpdate).toHaveBeenCalledOnce();
    });

    it('offers the decimal keyboard for the price', async () => {
      const { screen } = await renderRow({ editing: true, item: coffee, currency: yen });
      await expect
        .element(screen.getByRole('textbox', { name: 'Price in JPY' }))
        .toHaveAttribute('inputmode', 'decimal');
    });

    it('deletes the item from its delete button', async () => {
      const { screen, onDelete } = await renderRow({ editing: true, item: coffee });
      await userEvent.click(screen.getByRole('button', { name: 'Delete Café' }));
      expect(onDelete).toHaveBeenCalledExactlyOnceWith('item-0');
    });
  });
});
