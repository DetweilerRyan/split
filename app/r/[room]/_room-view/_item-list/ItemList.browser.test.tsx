import { fakePageHide } from '../pageHide.testing';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { type ReceiptItem, itemIdSchema, participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { ItemList } from './ItemList';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import { fakeViewerLocale } from '../viewerLocale.testing';

/** An item's price as the room reads it from the number stored. */
function price(stored: number) {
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
  claims: { [alex.id]: true },
};
const bread: ReceiptItem = {
  id: itemIdSchema.parse('item-1'),
  name: 'Bread',
  en: '',
  eur: price(3),
  order: 1,
  claims: { [sam.id]: true },
};
const gone = participantIdSchema.parse('p-gone');
const cake: ReceiptItem = {
  id: itemIdSchema.parse('item-3'),
  name: 'Cake',
  en: '',
  eur: price(5),
  order: 3,
  claims: { [gone]: true },
};
const water: ReceiptItem = {
  id: itemIdSchema.parse('item-2'),
  name: 'Water',
  en: '',
  eur: price(2),
  order: 2,
  claims: {},
};

async function renderList(props: Partial<Parameters<typeof ItemList>[0]> = {}) {
  const handlers = { onClaim: vi.fn(), onClaimAll: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn() };
  const screen = await render(
    <ItemList
      items={[tortilla, bread, water]}
      participants={[alex, sam]}
      activeId={alex.id}
      editing={false}
      currency={euro}
      total={17}
      filter="all"
      {...handlers}
      {...props}
    />,
    { wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper },
  );
  function row(name: string) {
    return screen.getByRole('button', { name, exact: true });
  }
  return { screen, row, ...handlers };
}

describe('ItemList', () => {
  it('shows how many items there are and their total', async () => {
    const { screen } = await renderList();
    const list = screen.getByRole('region', { name: 'Receipt items' });
    await expect.element(list.getByText('3 line items · tap to claim')).toBeVisible();
    await expect.element(list.getByText('€17.00')).toBeVisible();
  });

  it('shows every item under the all filter', async () => {
    const { row } = await renderList();
    await expect.element(row('Tortilla')).toBeVisible();
    await expect.element(row('Bread')).toBeVisible();
    await expect.element(row('Water')).toBeVisible();
  });

  it('shows only items nobody has claimed under the unclaimed filter', async () => {
    const { row } = await renderList({ filter: 'unclaimed' });
    await expect.element(row('Water')).toBeVisible();
    await expect.element(row('Tortilla')).not.toBeInTheDocument();
    await expect.element(row('Bread')).not.toBeInTheDocument();
  });

  it('shows an item claimed only by someone no longer in the room under the unclaimed filter', async () => {
    const { row } = await renderList({ items: [tortilla, cake], filter: 'unclaimed' });
    await expect.element(row('Cake')).toBeVisible();
    await expect.element(row('Tortilla')).not.toBeInTheDocument();
  });

  it('shows the total it is given, not the sum of the prices', async () => {
    const halfYen = [
      { ...water, eur: price(1.5) },
      { ...bread, eur: price(1.5) },
    ];
    const { screen } = await renderList({ items: halfYen, currency: yen, total: 4 });
    const list = screen.getByRole('region', { name: 'Receipt items' });
    await expect.element(list.getByText('¥4', { exact: true })).toBeVisible();
  });

  it('shows only your items under the mine filter', async () => {
    const { row } = await renderList({ filter: 'mine' });
    await expect.element(row('Tortilla')).toBeVisible();
    await expect.element(row('Bread')).not.toBeInTheDocument();
    await expect.element(row('Water')).not.toBeInTheDocument();
  });

  it('shows none of the items under the mine filter for someone no longer in the room', async () => {
    const { screen } = await renderList({ items: [cake], filter: 'mine', activeId: gone });
    await expect.element(screen.getByText('No items match this filter.')).toBeVisible();
  });

  it('shows no items under the mine filter before you choose who you are', async () => {
    const { screen } = await renderList({ filter: 'mine', activeId: null });
    await expect.element(screen.getByText('No items match this filter.')).toBeVisible();
  });

  it('still counts and totals every item while a filter hides some', async () => {
    const { screen } = await renderList({ filter: 'unclaimed' });
    await expect.element(screen.getByText('3 line items · tap to claim')).toBeVisible();
    await expect.element(screen.getByText('€17.00')).toBeVisible();
  });

  it("passes a row's claim for everyone on, with everyone on the bill", async () => {
    const { screen, onClaimAll } = await renderList({ items: [water] });
    await userEvent.click(screen.getByRole('button', { name: 'All', exact: true }));
    expect(onClaimAll).toHaveBeenCalledExactlyOnceWith('item-2', [alex, sam], true);
  });

  it('offers its rows for editing while editing, and passes their edits on', async () => {
    const { screen, onUpdate } = await renderList({ items: [water], editing: true });
    await userEvent.fill(screen.getByRole('textbox', { name: 'Item name' }), 'Sparkling water');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith('item-2', 'name', 'Sparkling water');
  });

  it("passes a row's deletion on while editing", async () => {
    const { screen, onDelete } = await renderList({ items: [water], editing: true });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Water' }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('item-2');
  });

  it('offers no fields to edit while not editing', async () => {
    const { screen } = await renderList({ items: [water] });
    await expect
      .element(screen.getByRole('textbox', { name: 'Item name' }))
      .not.toBeInTheDocument();
  });

  it("passes a row's claim on, for you", async () => {
    const { row, onClaim } = await renderList();
    await userEvent.click(row('Water'));
    expect(onClaim).toHaveBeenCalledExactlyOnceWith('item-2', 'p-alex');
  });

  describe('saying how each row is shared', () => {
    const dessert: ReceiptItem = {
      id: itemIdSchema.parse('item-4'),
      name: 'Dessert',
      en: '',
      eur: price(10),
      order: 4,
      claims: { [alex.id]: true, [sam.id]: true, [kim.id]: true },
    };

    function shown(props: Partial<Parameters<typeof ItemList>[0]>) {
      return renderList({ participants: [alex, sam, kim], ...props });
    }

    it('says no one has an item no one claims', async () => {
      const { screen } = await shown({ items: [water] });
      await expect.element(screen.getByText('Unclaimed')).toBeVisible();
    });

    it('says one person has an item alone', async () => {
      const { screen } = await shown({ items: [bread] });
      await expect.element(screen.getByText('Solo')).toBeVisible();
    });

    it('says what each person pays for an item that divides evenly', async () => {
      const { screen } = await shown({
        items: [{ ...tortilla, claims: { [alex.id]: true, [sam.id]: true } }],
      });
      await expect.element(screen.getByText('€6.00 each')).toBeVisible();
    });

    it('says what each person is charged for an item that doesn’t divide evenly', async () => {
      const { screen } = await shown({ items: [dessert] });
      await expect
        .element(screen.getByText('Alex €3.34 · Sam €3.33 · Kim €3.33', { exact: true }))
        .toBeVisible();
    });

    it('gives the leftover cent to whoever the receipt charges it to, by the item’s place', async () => {
      const { screen } = await shown({ items: [water, dessert] });
      await expect
        .element(screen.getByText('Alex €3.33 · Sam €3.34 · Kim €3.33', { exact: true }))
        .toBeVisible();
    });

    it('keeps each item’s place in the receipt while a filter hides the items before it', async () => {
      const { screen, row } = await shown({
        items: [tortilla, dessert],
        filter: 'mine',
        activeId: sam.id,
      });
      await expect.element(row('Tortilla')).not.toBeInTheDocument();
      await expect
        .element(screen.getByText('Alex €3.33 · Sam €3.34 · Kim €3.33', { exact: true }))
        .toBeVisible();
    });

    it('doesn’t count a claim by someone no longer in the room', async () => {
      const { screen } = await shown({
        items: [cake, { ...bread, claims: { [gone]: true, [sam.id]: true } }],
      });
      await expect.element(screen.getByText('Unclaimed')).toBeVisible();
      await expect.element(screen.getByText('Solo')).toBeVisible();
    });
  });
});
