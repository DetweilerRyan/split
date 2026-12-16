import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { sheetRises } from '@/components/ui/Sheet.testing';

import { ChooseWhoYouAre } from './ChooseWhoYouAre';
import { anneMarie, bob, fivePeople } from './people.testing';

async function renderSheet() {
  const handlers = { onClose: vi.fn(), onGone: vi.fn(), onSelect: vi.fn(), onPeople: vi.fn() };
  const risen = sheetRises();
  const screen = await render(
    <ChooseWhoYouAre participants={fivePeople} youId={anneMarie.id} open {...handlers} />,
  );
  const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
  // Taps only once the sheet has risen: a tap mid-rise can press on a row and lift on another,
  // as WebKit's slower rise showed. Its last control is all on screen before then, since the
  // sheet leaves room below it.
  await risen;
  return { screen, sheet, ...handlers };
}

describe('ChooseWhoYouAre', () => {
  it('marks who you are now among everyone on the bill', async () => {
    const { sheet } = await renderSheet();
    await expect
      .element(sheet.getByRole('button', { name: `${anneMarie.name} You, on this phone` }))
      .toHaveAttribute('aria-current', 'true');
  });

  it('makes this phone the person picked, and closes', async () => {
    const { sheet, onSelect, onClose } = await renderSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'Bob', exact: true }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(bob.id);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('asks for the People page for someone not listed, and closes', async () => {
    const { sheet, onPeople, onSelect, onClose } = await renderSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'People on this bill' }));
    expect(onPeople).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
