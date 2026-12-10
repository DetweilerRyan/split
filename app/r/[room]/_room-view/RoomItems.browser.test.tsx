import { fakePageHide } from './pageHide.testing';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { RoomItems } from './RoomItems';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { amountSchema } from '@/domain/money/amount';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { storeOver } from '@/sync/receiptStore.testing';
import { fakeViewerLocale } from './viewerLocale.testing';

// RoomItems renders its real banner and list over a real store, so these tests check what a
// person sees and does with the room's items. The banner and the list have tests of their own.
async function renderItems({
  editing = false,
  signedIn = true,
  editor = null as ReactNode,
  locale = 'en-US',
} = {}) {
  const store = storeOver();
  store.setMeta('currency', currencyCodeSchema.decode('EUR'));
  store.addItem('Pizza', '', amountSchema(defaultCurrencyCode).decode(10));
  store.addItem('Bread', '', amountSchema(defaultCurrencyCode).decode(3));
  const alex = store.addParticipant('Alex');
  store.addParticipant('Sam');
  const you: Participant | null = signedIn ? alex : null;
  const screen = await render(
    <RoomItems
      store={store}
      you={you}
      mode={editing ? { kind: 'editing', editor } : { kind: 'claiming' }}
    />,
    { wrapper: fakeViewerLocale({ locale, within: fakePageHide().wrapper }).wrapper },
  );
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

  it("gives the fields the viewer's locale while editing", async () => {
    const { screen } = await renderItems({ editing: true, locale: 'de-DE' });
    await expect
      .element(screen.getByRole('textbox', { name: 'Price in EUR' }).first())
      .toHaveValue('10,00');
  });

  it('shows the tips as unclaimed until someone claims an item, then no longer shows them', async () => {
    const store = storeOver();
    store.setMeta('currency', currencyCodeSchema.decode('EUR'));
    store.setMeta('cardTipEur', amountSchema(defaultCurrencyCode).decode(2));
    store.setMeta('cashTipEur', amountSchema(defaultCurrencyCode).decode(1));
    store.addItem('Coupon', '', amountSchema(defaultCurrencyCode).decode(-5));
    store.addItem('Pizza', '', amountSchema(defaultCurrencyCode).decode(10));
    const alex = store.addParticipant('Alex');
    const screen = await render(
      <RoomItems store={store} you={alex} mode={{ kind: 'claiming' }} />,
      { wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper },
    );
    await expect.element(screen.getByText('€10.00 + €3.00 tip unclaimed')).toBeVisible();
    // A discount is something claimed, so the tips go evenly to whoever claims it.
    await userEvent.click(screen.getByRole('button', { name: 'Coupon', exact: true }));
    await expect.element(screen.getByText('€10.00 unclaimed')).toBeVisible();
  });

  it('totals the list and the unclaimed amount as the receipt rounds each item', async () => {
    // Each item rounds to ¥2, so the receipt's items come to ¥4, not the ¥3 their prices add up to.
    const store = storeOver();
    store.setMeta('currency', currencyCodeSchema.decode('JPY'));
    store.addItem('Gum', '', amountSchema(defaultCurrencyCode).decode(1.5));
    store.addItem('Mint', '', amountSchema(defaultCurrencyCode).decode(1.5));
    const screen = await render(
      <RoomItems store={store} you={null} mode={{ kind: 'claiming' }} />,
      { wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper },
    );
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

  it('claims nothing when you tap an item before choosing who you are', async () => {
    const { screen } = await renderItems({ signedIn: false });
    // It's aria-disabled, which Playwright won't click unless forced; a person still can.
    await userEvent.click(screen.getByRole('button', { name: 'Pizza', exact: true }), {
      force: true,
    });
    await expect.element(screen.getByText('€13.00 unclaimed')).toBeVisible();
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

  it("saves the items' edits and deletions to the room while editing", async () => {
    const { screen } = await renderItems({ editing: true });
    await userEvent.fill(screen.getByRole('textbox', { name: 'Item name' }).first(), 'Calzone');
    await userEvent.tab();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Calzone' }));
    await expect.element(screen.getByText('€3.00 unclaimed')).toBeVisible();
  });

  it('shows the editor it is given between the banner and the list while editing', async () => {
    const { screen } = await renderItems({ editing: true, editor: <p>The editor</p> });
    const banner = screen.getByText('€13.00 unclaimed').element();
    const editor = screen.getByText('The editor').element();
    const list = screen.getByRole('region', { name: 'Receipt items' }).element();
    expect(banner.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(editor.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
