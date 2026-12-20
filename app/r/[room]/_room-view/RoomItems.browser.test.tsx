import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import {
  type StoredItem,
  type StoredRoom,
  participantNamed,
  storeHolding,
} from '@/sync/receiptStore.testing';

import { RoomItems } from './RoomItems';
import { fakeViewerLocale } from './viewerLocale.testing';

const alex = participantNamed('Alex', 0);
const sam = participantNamed('Sam', 1);

/** An item as the room stores it, which nobody has claimed. */
function unclaimed(name: string, eur: number): StoredItem {
  return { name, eur, claimedBy: [] };
}

/** A euro receipt for Alex and Sam. */
const lunch: StoredRoom = {
  meta: { currency: 'EUR' },
  participants: [alex, sam],
  items: [unclaimed('Pizza', 10), unclaimed('Bread', 3)],
};

// RoomItems renders its real banner and list over a real store, so these tests check what a
// person sees and does with the room's items. The banner and the list have tests of their own.
async function renderItems({
  room = lunch,
  panel = null as ReactNode,
  locale = 'en-US',
}: {
  readonly room?: StoredRoom;
  readonly panel?: ReactNode;
  readonly locale?: string;
} = {}) {
  const screen = await render(<RoomItems store={storeHolding(room)} you={alex} panel={panel} />, {
    wrapper: fakeViewerLocale({ locale }).wrapper,
  });
  function item(name: string) {
    return screen.getByRole('article').filter({ hasText: name });
  }
  return { screen, item };
}

describe('RoomItems', () => {
  it("shows how much of the room's items is still unclaimed", async () => {
    const { screen } = await renderItems();
    await expect.element(screen.getByText('€13.00 unclaimed')).toBeVisible();
  });

  it("writes what is unclaimed, the total and each price in the viewer's locale", async () => {
    const { screen, item } = await renderItems({ locale: 'de-DE' });
    await expect.element(screen.getByText('13,00\u00a0€ unclaimed')).toBeVisible();
    const list = screen.getByRole('region', { name: 'Receipt items' });
    await expect.element(list.getByText('13,00\u00a0€', { exact: true })).toBeVisible();
    await expect.element(item('Pizza').getByText('10,00\u00a0€', { exact: true })).toBeVisible();
  });

  it('shows the tips as unclaimed until someone claims an item, then no longer shows them', async () => {
    const { screen } = await renderItems({
      room: {
        ...lunch,
        meta: { currency: 'EUR', cardTipEur: 2, cashTipEur: 1 },
        items: [unclaimed('Coupon', -5), unclaimed('Pizza', 10)],
      },
    });
    await expect.element(screen.getByText('€10.00 + €3.00 tip unclaimed')).toBeVisible();
    // A discount is something claimed, so the tips go evenly to whoever claims it.
    await userEvent.click(screen.getByRole('button', { name: 'Coupon', exact: true }));
    await expect.element(screen.getByText('€10.00 unclaimed')).toBeVisible();
  });

  it('totals the list and the unclaimed amount as the receipt rounds each item', async () => {
    // Each item rounds to ¥2, so the receipt's items come to ¥4, not the ¥3 their prices add up to.
    const { screen } = await renderItems({
      room: {
        ...lunch,
        meta: { currency: 'JPY' },
        items: [unclaimed('Gum', 1.5), unclaimed('Mint', 1.5)],
      },
    });
    const list = screen.getByRole('region', { name: 'Receipt items' });
    await expect.element(list.getByText('¥4', { exact: true })).toBeVisible();
    await expect.element(screen.getByText('¥4 unclaimed')).toBeVisible();
  });

  it('claims an item for you when you tap it, and saves it to the room', async () => {
    const { screen, item } = await renderItems();
    await userEvent.click(screen.getByRole('button', { name: 'Pizza', exact: true }));
    await expect.element(item('Pizza').getByText('Solo')).toBeVisible();
    await expect.element(screen.getByText('€3.00 unclaimed')).toBeVisible();
  });

  it('claims an item for everyone', async () => {
    const { item } = await renderItems();
    await userEvent.click(item('Pizza').getByRole('button', { name: 'All', exact: true }));
    await expect.element(item('Pizza').getByText('€5.00 each')).toBeVisible();
  });

  it("filters the list by the banner's filter", async () => {
    const { screen } = await renderItems();
    await userEvent.click(screen.getByRole('button', { name: 'Pizza', exact: true }));
    await userEvent.click(screen.getByRole('button', { name: 'unclaimed', exact: true }));
    await expect
      .element(screen.getByRole('button', { name: 'Pizza', exact: true }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: 'Bread', exact: true })).toBeVisible();
  });

  it('shows the panel it is given between the banner and the list, whose items can still be claimed', async () => {
    const { screen, item } = await renderItems({ panel: <p>The panel</p> });
    const banner = screen.getByText('€13.00 unclaimed').element();
    const panel = screen.getByText('The panel').element();
    const list = screen.getByRole('region', { name: 'Receipt items' }).element();
    expect(banner.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Pizza', exact: true }));
    await expect.element(item('Pizza').getByText('Solo')).toBeVisible();
  });
});
