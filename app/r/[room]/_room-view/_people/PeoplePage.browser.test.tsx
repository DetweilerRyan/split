import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { RoomLinkContext } from '../RoomLink';
import {
  PEOPLE_HREF,
  anneMarie,
  connectionFor,
  bob,
  fivePeople,
  personHref,
  secondBob,
} from './people.testing';
import { PeoplePage } from './PeoplePage';

const ADD_HREF = `${PEOPLE_HREF}/new`;

async function renderPage(
  participants: readonly Participant[] = fivePeople,
  returnedFrom: ParticipantId | null = null,
) {
  const onBack = vi.fn();
  const follow = vi.fn<(href: string) => void>();
  const screen = await render(
    <RoomLinkContext value={follow}>
      <PeoplePage
        participants={participants}
        youId={anneMarie.id}
        onBack={onBack}
        personHref={personHref}
        addHref={ADD_HREF}
        returnedFrom={returnedFrom}
        connection={connectionFor(fakeScheduler())}
      />
    </RoomLinkContext>,
  );
  return { screen, onBack, follow };
}

describe('PeoplePage', () => {
  it('lists everyone in the order they were added, each a link to their page, then Add someone', async () => {
    const { screen } = await renderPage();
    const links = screen.getByRole('link').all();
    expect(links.map((link) => link.element().textContent)).toStrictEqual([
      ...fivePeople.map((person) =>
        person.id === anneMarie.id
          ? `${person.name}You, on this phone`
          : `${person.name}${person.number === null ? '' : ` ${person.number}`}`,
      ),
      'Add someone',
    ]);
    await expect
      .element(screen.getByRole('link', { name: 'Bob 2' }))
      .toHaveAttribute('href', personHref(secondBob.id));
    await expect
      .element(screen.getByRole('link', { name: 'Add someone' }))
      .toHaveAttribute('href', ADD_HREF);
  });

  it('marks your own row', async () => {
    const { screen } = await renderPage();
    await expect
      .element(screen.getByRole('link', { name: `${anneMarie.name} You, on this phone` }))
      .toHaveAttribute('aria-current', 'true');
    await expect
      .element(screen.getByRole('link', { name: 'Bob', exact: true }))
      .not.toHaveAttribute('aria-current');
  });

  it('follows a row to the person’s page in the room', async () => {
    const { screen, follow } = await renderPage();
    await userEvent.click(screen.getByRole('link', { name: 'Bob', exact: true }));
    expect(follow).toHaveBeenCalledExactlyOnceWith(personHref(bob.id));
  });

  it('leaves for the room on Back, its heading taking focus as it opens', async () => {
    const { screen, onBack } = await renderPage();
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'People on this bill' }))
      .toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('puts focus back on the row of the person whose page it was reached back from', async () => {
    const { screen } = await renderPage(fivePeople, bob.id);
    await expect.element(screen.getByRole('link', { name: 'Bob', exact: true })).toHaveFocus();
  });

  it('puts focus on its heading when the person it was reached back from has gone', async () => {
    const { screen } = await renderPage(
      fivePeople.filter(({ id }) => id !== bob.id),
      bob.id,
    );
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'People on this bill' }))
      .toHaveFocus();
  });

  it('says when nobody is on the bill yet, and still offers Add someone', async () => {
    const { screen } = await renderPage([]);
    await expect.element(screen.getByText('Nobody’s on this bill yet.')).toBeVisible();
    await expect.element(screen.getByRole('link', { name: 'Add someone' })).toBeVisible();
  });
});
