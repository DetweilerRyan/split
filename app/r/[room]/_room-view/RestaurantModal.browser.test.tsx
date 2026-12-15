import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { roomIdSchema } from '@/domain/room/roomId';

import { RestaurantModal } from './RestaurantModal';
import { fakeViewerLocale } from './viewerLocale.testing';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000002');

/** The restaurant's details, as the room stores them. */
const noDetails = {
  title: 'Trattoria Da Enzo',
  address: '',
  phone: '',
  website: '',
  purchasedAt: '',
  mealType: '',
};

/** Renders the dialog for the restaurant with `details`, written as the room stores them. */
async function renderModal(details: Partial<typeof noDetails> = {}, locale = 'en-US') {
  const onClose = vi.fn();
  const { title, address, phone, website, purchasedAt, mealType } = roomMetaSchema.parse({
    ...noDetails,
    ...details,
  });
  const screen = await render(
    <RestaurantModal
      {...{ title, address, phone, website, purchasedAt, mealType }}
      roomId={roomId}
      open
      onClose={onClose}
      onGone={vi.fn()}
    />,
    { wrapper: fakeViewerLocale({ locale }).wrapper },
  );
  return { screen, onClose, dialog: screen.getByRole('dialog', { name: 'Trattoria Da Enzo' }) };
}

describe('RestaurantModal', () => {
  it('lists when, the meal, the address, the phone and the website, each linked', async () => {
    const { dialog } = await renderModal({
      purchasedAt: '2026-03-06T19:30',
      mealType: 'Dinner',
      address: 'Via dei Vascellari 29, Rome',
      phone: '+39 06 581 2260',
      website: 'daenzoal29.com',
    });
    await expect.element(dialog.getByText(/^Fri, Mar 6, 2026 · 7:30\sPM$/)).toBeVisible();
    await expect.element(dialog.getByText('Dinner')).toBeVisible();
    await expect
      .element(dialog.getByRole('link', { name: 'Via dei Vascellari 29, Rome' }))
      .toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=Trattoria+Da+Enzo+Via+dei+Vascellari+29%2C+Rome',
      );
    await expect
      .element(dialog.getByRole('link', { name: '+39 06 581 2260' }))
      .toHaveAttribute('href', 'tel:+39065812260');
    await expect
      .element(dialog.getByRole('link', { name: 'daenzoal29.com' }))
      .toHaveAttribute('href', 'https://daenzoal29.com/');
    await expect.element(dialog.getByText(/^Can't read this/)).not.toBeInTheDocument();
  });

  it('shows only the day when the receipt has no time', async () => {
    const { dialog } = await renderModal({ purchasedAt: '2026-03-06' });
    await expect.element(dialog.getByText('Fri, Mar 6, 2026', { exact: true })).toBeVisible();
  });

  it("writes when it was in the viewer's locale", async () => {
    const { dialog } = await renderModal({ purchasedAt: '2026-03-06T19:30' }, 'de-DE');
    await expect
      .element(dialog.getByText('Fr., 6. März 2026 · 19:30', { exact: true }))
      .toBeVisible();
  });

  it('links a website that has a scheme as written', async () => {
    const { dialog } = await renderModal({ website: 'http://daenzoal29.com/menu' });
    await expect
      .element(dialog.getByRole('link', { name: 'http://daenzoal29.com/menu' }))
      .toHaveAttribute('href', 'http://daenzoal29.com/menu');
  });

  it('shows a website that is not a domain as written, without linking it, and says it can’t be read', async () => {
    const { dialog } = await renderModal({ website: 'info@daenzoal29.com' });
    await expect.element(dialog.getByText('info@daenzoal29.com', { exact: true })).toBeVisible();
    await expect.element(dialog.getByText("Can't read this website")).toBeVisible();
    await expect.element(dialog.getByRole('link')).not.toBeInTheDocument();
  });

  it('shows a phone number with no digit as written, without linking it, and says it can’t be read', async () => {
    const { dialog } = await renderModal({ phone: 'ask at the bar' });
    await expect.element(dialog.getByText('ask at the bar', { exact: true })).toBeVisible();
    await expect.element(dialog.getByText("Can't read this phone number")).toBeVisible();
    await expect.element(dialog.getByRole('link')).not.toBeInTheDocument();
  });

  it('shows a purchase time that is not a date as written, and says it can’t be read', async () => {
    const { dialog } = await renderModal({ purchasedAt: 'last Friday' });
    await expect.element(dialog.getByText('last Friday', { exact: true })).toBeVisible();
    await expect.element(dialog.getByText("Can't read this date")).toBeVisible();
  });

  it('says so when the receipt has no restaurant details', async () => {
    const { dialog } = await renderModal();
    await expect
      .element(dialog.getByText('No restaurant details were found on this receipt.'))
      .toBeVisible();
    await expect
      .element(dialog.getByText('room: urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000002'))
      .toBeVisible();
  });

  it('closes from its close button', async () => {
    const { screen, onClose } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });
});
