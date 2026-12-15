import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import type { Participant } from '@/domain/receipt/roomSnapshot';

import { RoomLinkContext } from '../RoomLink';
import { PEOPLE_HREF, fivePeople } from './people.testing';
import { WhoHadTheMeal } from './WhoHadTheMeal';

async function renderChips(participants: readonly Participant[]) {
  const follow = vi.fn<(href: string) => void>();
  const screen = await render(
    <RoomLinkContext value={follow}>
      <WhoHadTheMeal participants={participants} peopleHref={PEOPLE_HREF} />
    </RoomLinkContext>,
  );
  return { screen, follow };
}

describe('WhoHadTheMeal', () => {
  it('shows every name in full, in the order they were added, the second Bob with his number', async () => {
    const { screen } = await renderChips(fivePeople);
    const section = screen.getByRole('region', { name: 'Who had the meal' });
    expect(
      section
        .getByRole('listitem')
        .all()
        .map((chip) => chip.element().textContent),
    ).toStrictEqual(
      fivePeople.map(({ name, number }) => `${name}${number === null ? '' : ` ${number}`}`),
    );
  });

  it('leads to the People page from People, in the room', async () => {
    const { screen, follow } = await renderChips(fivePeople);
    const people = screen.getByRole('link', { name: 'People on this bill' });
    await expect.element(people).toHaveAttribute('href', PEOPLE_HREF);
    await userEvent.click(people);
    expect(follow).toHaveBeenCalledExactlyOnceWith(PEOPLE_HREF);
  });

  it('says when nobody is on the bill yet, with the way to add people', async () => {
    const { screen } = await renderChips([]);
    await expect.element(screen.getByText('Nobody’s on this bill yet.')).toBeVisible();
    await expect
      .element(screen.getByRole('link', { name: 'Add people' }))
      .toHaveAttribute('href', PEOPLE_HREF);
  });
});
