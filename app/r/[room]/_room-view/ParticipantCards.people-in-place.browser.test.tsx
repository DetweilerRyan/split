import { useState } from 'react';
import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { Participant, ParticipantId } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { ParticipantCards } from './ParticipantCards';
import {
  SETTLES_MS,
  animationsWithin,
  fades,
  moves,
  openASheet,
  settled,
} from './usePeopleInPlace.testing';
import { useReceiptStore } from './useReceiptStore';
import { fakeViewerLocale } from './viewerLocale.testing';

// How each person's card moves as others join and leave (#397), as the joining screen's names do.
// Each change reaches the cards through the room's store, as another phone's does.

const ana = participantNamed('Ana', 0);
const ben = participantNamed('Ben', 1);
const cy = participantNamed('Cy', 2);

/**
 * The cards over a room holding lunch for `people`: a $12 burger no one has claimed. `removeHere`
 * removes someone on this phone, as the room's window of who's at the table does.
 */
async function renderCards(people: readonly Participant[]) {
  const store = storeHolding({
    meta: { title: 'Lunch', currency: 'USD' },
    participants: people,
    items: [{ name: 'Burger', eur: 12, claimedBy: [] }],
  });
  let removeHere: ((id: ParticipantId) => void) | undefined;
  function Room() {
    const [removedHere, setRemovedHere] = useState<readonly ParticipantId[]>([]);
    removeHere = (id) => {
      setRemovedHere((removed) => [...removed, id]);
      store.removeParticipant(id);
    };
    return <ParticipantCards snapshot={useReceiptStore(store)} removedHere={removedHere} />;
  }
  const { wrapper } = fakeViewerLocale();
  const screen = await render(<Room />, { wrapper });
  /** Where the top of the card headed `name` is on the screen now. */
  function topOfCard(name: string) {
    return screen.getByRole('heading', { name, exact: true }).element().getBoundingClientRect().top;
  }
  return { screen, store, topOfCard, removeHere: (id: ParticipantId) => removeHere?.(id) };
}

describe("each person's card", () => {
  it('fades in the card of someone another phone adds, and moves no other', async () => {
    const { store, topOfCard } = await renderCards([ana, ben]);
    const bensTop = topOfCard('Ben');

    const played = animationsWithin(SETTLES_MS);
    store.addParticipant('Cy');

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
    expect(moves(await played)).toStrictEqual([]);
    expect(topOfCard('Ben')).toBe(bensTop);
  });

  it('fades out the card of someone another phone removes, leaving its room until a tap elsewhere', async () => {
    const { screen, store, topOfCard } = await renderCards([ana, ben, cy]);
    const bensTop = topOfCard('Ben');
    const cysTop = topOfCard('Cy');

    const played = animationsWithin(SETTLES_MS);
    store.removeParticipant(ben.id);

    expect(fades(await played)).toStrictEqual(['person-fade-out']);
    await expect
      .element(screen.getByRole('heading', { name: 'Ben', exact: true }))
      .not.toBeInTheDocument();
    expect(topOfCard('Cy')).toBe(cysTop);
    await settled();
    await userEvent.click(screen.getByRole('heading', { name: 'Per-person totals' }));
    await expect.poll(() => topOfCard('Cy')).toBe(bensTop);
  });

  it('changes what someone owes in place, playing nothing', async () => {
    const { screen, store } = await renderCards([ana, ben]);
    const [burger] = store.getSnapshot().items;
    assert(burger !== undefined);

    const played = animationsWithin(SETTLES_MS);
    store.toggleClaim(burger.id, ana.id);

    await expect.element(screen.getByText('Items $12.00 · tips $0.00')).toBeVisible();
    expect(await played).toStrictEqual([]);
  });

  it('closes up after someone removed on this phone, once the sheet they were removed in is gone', async () => {
    const { store, topOfCard, removeHere } = await renderCards([ana, ben, cy]);
    const bensTop = topOfCard('Ben');
    const sheet = openASheet();
    onTestFinished(sheet.close);

    const whileOpen = animationsWithin(SETTLES_MS);
    removeHere(ben.id);
    expect(await whileOpen).toStrictEqual([]);
    expect(store.getSnapshot().participants.map(({ name }) => name)).toStrictEqual(['Ana', 'Cy']);

    const played = animationsWithin(SETTLES_MS);
    sheet.close();

    expect(fades(await played)).toStrictEqual(['person-fade-out']);
    expect(moves(await played)).toHaveLength(1);
    expect(topOfCard('Cy')).toBe(bensTop);
  });

  it('plays nothing while a sheet is open over the cards, and fades in who joined once it goes', async () => {
    const { screen, store } = await renderCards([ana, ben]);
    const sheet = openASheet();
    onTestFinished(sheet.close);

    const whileOpen = animationsWithin(SETTLES_MS);
    store.addParticipant('Cy');
    expect(await whileOpen).toStrictEqual([]);

    const played = animationsWithin(SETTLES_MS);
    sheet.close();

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
    await expect.element(screen.getByRole('heading', { name: 'Cy', exact: true })).toBeVisible();
  });

  it('keeps the room someone another phone removed left at a tap in a sheet', async () => {
    const { screen, store, topOfCard } = await renderCards([ana, ben, cy]);
    const cysTop = topOfCard('Cy');
    store.removeParticipant(ben.id);
    await expect
      .element(screen.getByRole('heading', { name: 'Ben', exact: true }))
      .not.toBeInTheDocument();
    await settled();
    const sheet = openASheet();
    onTestFinished(sheet.close);

    const played = animationsWithin(SETTLES_MS);
    await userEvent.click(sheet.button);
    sheet.close();

    expect(await played).toStrictEqual([]);
    expect(topOfCard('Cy')).toBe(cysTop);
  });
});
