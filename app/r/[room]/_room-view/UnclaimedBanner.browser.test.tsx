import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { type ReceiptItem, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { UnclaimedBanner } from './UnclaimedBanner';
import { fakeViewerLocale } from './viewerLocale.testing';

/** An item's price as the room reads it from the number stored. */
function price(stored: number) {
  return parsedFieldGenericSchema(amountSchema(defaultCurrencyCode)).parse(stored);
}

const euro = currencyCodeSchema.decode('EUR');
const yen = currencyCodeSchema.decode('JPY');
const alex = { id: personIdFor('alex'), name: 'Alex', number: null, colorIdx: 0 } as const;
const gone = personIdFor('gone');

function item(id: string, eur: number, claimed: boolean): ReceiptItem {
  return {
    id: itemIdSchema.parse(id),
    name: id,
    en: '',
    eur: price(eur),
    claims: claimed ? { [alex.id]: true } : {},
  };
}

/** What's left unassigned on top of the items: `amounts`, and 0 of the rest. */
function unassignedOnly(
  amounts: Partial<Parameters<typeof UnclaimedBanner>[0]['unassigned']>,
): Parameters<typeof UnclaimedBanner>[0]['unassigned'] {
  return { unassignedTax: 0, unassignedServiceCharge: 0, unassignedTip: 0, ...amounts };
}

async function renderBanner(props: Partial<Parameters<typeof UnclaimedBanner>[0]> = {}) {
  const onFilter = vi.fn();
  const items = [item('item-0', 10, true), item('item-1', 4, false)];
  const screen = await render(
    <UnclaimedBanner
      items={items}
      participants={[alex]}
      currency={euro}
      unassigned={unassignedOnly({})}
      filter="all"
      onFilter={onFilter}
      {...props}
    />,
    { wrapper: fakeViewerLocale().wrapper },
  );
  return { screen, onFilter };
}

describe('UnclaimedBanner', () => {
  it('shows how much is still unclaimed', async () => {
    const { screen } = await renderBanner();
    await expect.element(screen.getByText('€4.00 unclaimed')).toBeVisible();
  });

  it('says all is claimed once every item has a claim', async () => {
    const { screen } = await renderBanner({ items: [item('item-0', 10, true)] });
    await expect.element(screen.getByText('All claimed')).toBeVisible();
  });

  it('counts a claim that is off as no claim', async () => {
    const off = { ...item('item-0', 10, false), claims: { [alex.id]: false } };
    const { screen } = await renderBanner({ items: [off] });
    await expect.element(screen.getByText('€10.00 unclaimed')).toBeVisible();
  });

  it('shows how much of the total is claimed', async () => {
    const items = [item('item-0', 12, true), item('item-1', 4, false)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '75');
  });

  it('keeps the bar short of full while a few cents are unclaimed', async () => {
    const items = [item('item-0', 9.96, true), item('item-1', 0.04, false)];
    const { screen } = await renderBanner({ items });
    const bar = screen.getByRole('progressbar', { name: 'Claimed' });
    await expect.element(bar).toHaveAttribute('value', '99');
    await expect.element(bar).toHaveAccessibleDescription('€0.04 unclaimed');
  });

  it('fills the bar and describes it as all claimed once every item has a claim', async () => {
    const { screen } = await renderBanner({ items: [item('item-0', 10, true)] });
    const bar = screen.getByRole('progressbar', { name: 'Claimed' });
    await expect.element(bar).toHaveAttribute('value', '100');
    await expect.element(bar).toHaveAccessibleDescription('All claimed');
  });

  it('measures the share of items claimed when every item is free', async () => {
    const items = [item('item-0', 0, true), item('item-1', 0, false)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '50');
  });

  it('leaves an unclaimed discount out of the bar', async () => {
    // Pizza €20 claimed, Drinks €10 unclaimed, Coupon −€20 unclaimed: €20 of the €30 charged.
    const items = [item('item-0', 20, true), item('item-1', 10, false), item('item-2', -20, false)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '66');
    await expect.element(screen.getByText('€10.00 unclaimed')).toBeVisible();
  });

  it('holds the bar short of full, and not all claimed, while only a discount is unclaimed', async () => {
    const items = [item('item-0', 10, true), item('item-1', -3, false)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '99');
    await expect.element(screen.getByText('1 item unclaimed')).toBeVisible();
    await expect.element(screen.getByText('All claimed')).not.toBeInTheDocument();
  });

  it('counts the items unclaimed when none of them costs anything', async () => {
    const items = [item('item-0', 10, true), item('item-1', 0, false), item('item-2', -3, false)];
    const { screen } = await renderBanner({ items });
    await expect.element(screen.getByText('2 items unclaimed')).toBeVisible();
  });

  it('shows the money unclaimed, not the count, while anything that costs something is unclaimed', async () => {
    const items = [item('item-0', 4, false), item('item-1', -3, false)];
    const { screen } = await renderBanner({ items });
    await expect.element(screen.getByText('€4.00 unclaimed')).toBeVisible();
  });

  it('measures the share of items claimed when every item is free or a discount', async () => {
    const items = [item('item-0', 0, true), item('item-1', -10, false)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '50');
  });

  it('fills the bar when every free item is claimed', async () => {
    const items = [item('item-0', 0, true), item('item-1', 0, true)];
    const { screen } = await renderBanner({ items });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '100');
  });

  it('shows neither bar nor claimed status when the receipt has no items', async () => {
    const { screen } = await renderBanner({ items: [] });
    await expect.element(screen.getByRole('progressbar')).not.toBeInTheDocument();
    await expect.element(screen.getByText('All claimed')).not.toBeInTheDocument();
    await expect.element(screen.getByText(/\d unclaimed$/)).not.toBeInTheDocument();
  });

  it('counts a claim by someone no longer in the room as no claim', async () => {
    const left = { ...item('item-0', 10, false), claims: { [gone]: true } };
    const { screen } = await renderBanner({ items: [left] });
    await expect.element(screen.getByText('€10.00 unclaimed')).toBeVisible();
  });

  it('leaves a claim by someone no longer in the room out of the bar', async () => {
    const left = { ...item('item-1', 10, false), claims: { [gone]: true } };
    const { screen } = await renderBanner({
      items: [item('item-0', 10, true), left],
    });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAttribute('value', '50');
  });

  it('still shows an unclaimed item that costs nothing, rather than all claimed', async () => {
    const items = [item('item-0', 10, true), item('item-1', 0, false)];
    const { screen } = await renderBanner({ items });
    await expect.element(screen.getByText('1 item unclaimed')).toBeVisible();
  });

  it('rounds each unclaimed price to whole yen before adding them up', async () => {
    const halfYen = [item('item-0', 1.5, false), item('item-1', 1.5, false)];
    const { screen } = await renderBanner({
      items: halfYen,
      currency: yen,
    });
    await expect.element(screen.getByText('¥4 unclaimed')).toBeVisible();
  });

  it('adds a tip no one is charged to the money unclaimed, describing the bar with both', async () => {
    const { screen } = await renderBanner({
      items: [item('item-0', 10, false)],
      unassigned: unassignedOnly({ unassignedTip: 6 }),
    });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Claimed' }))
      .toHaveAccessibleDescription('€10.00 + €6.00 tip unclaimed');
  });

  it('adds a tip no one is charged after the count of items unclaimed', async () => {
    const items = [item('item-0', 0, false), item('item-1', -3, false)];
    const { screen } = await renderBanner({
      items,
      unassigned: unassignedOnly({ unassignedTip: 6 }),
    });
    await expect.element(screen.getByText('2 items + €6.00 tip unclaimed')).toBeVisible();
  });

  it('shows a tip no one is charged, rather than all claimed, once every item is claimed', async () => {
    const { screen } = await renderBanner({
      items: [item('item-0', -3, true)],
      unassigned: unassignedOnly({ unassignedTip: 6 }),
    });
    await expect.element(screen.getByText('€6.00 tip unclaimed')).toBeVisible();
    await expect.element(screen.getByText('All claimed')).not.toBeInTheDocument();
  });

  it('adds tax, a service charge and a tip no one is charged, in that order, after the money unclaimed', async () => {
    const { screen } = await renderBanner({
      items: [item('item-0', 16, false)],
      unassigned: unassignedOnly({
        unassignedTax: 1.6,
        unassignedServiceCharge: 2,
        unassignedTip: 3,
      }),
    });
    await expect
      .element(screen.getByText('€16.00 + €1.60 tax + €2.00 service charge + €3.00 tip unclaimed'))
      .toBeVisible();
  });

  it('shows a tip no one is charged, without a bar, when the receipt has no items', async () => {
    const { screen } = await renderBanner({
      items: [],
      unassigned: unassignedOnly({ unassignedTip: 6 }),
    });
    await expect.element(screen.getByText('€6.00 tip unclaimed')).toBeVisible();
    await expect.element(screen.getByRole('progressbar')).not.toBeInTheDocument();
  });

  it.each(['all', 'unclaimed', 'mine'] as const)(
    'shows the %s filter as the one pressed while it is chosen',
    async (filter) => {
      const { screen } = await renderBanner({ filter });
      const filters = screen.getByRole('group', { name: 'Show items' });
      for (const value of ['all', 'unclaimed', 'mine']) {
        await expect
          .element(filters.getByRole('button', { name: value, exact: true }))
          .toHaveAttribute('aria-pressed', String(value === filter));
      }
    },
  );

  it('chooses each filter from its button', async () => {
    const { screen, onFilter } = await renderBanner();
    await userEvent.click(screen.getByRole('button', { name: 'unclaimed' }));
    await userEvent.click(screen.getByRole('button', { name: 'mine' }));
    await userEvent.click(screen.getByRole('button', { name: 'all' }));
    expect(onFilter.mock.calls).toStrictEqual([['unclaimed'], ['mine'], ['all']]);
  });
});
