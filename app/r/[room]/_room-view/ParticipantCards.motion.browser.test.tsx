import { useState } from 'react';
import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { animationsWithin, recordAnimations } from './animations.motion.testing';
import { ParticipantCards } from './ParticipantCards';
import { SETTLES_MS } from './usePeopleInPlace.motion.testing';
import { fades, moves, openASheet, settled } from './usePeopleInPlace.testing';
import { useReceiptStore } from './useReceiptStore';
import { fakeViewerLocale } from './viewerLocale.testing';

// How each person's card moves as others join and leave (#397), as the joining screen's names do.
// Each change reaches the cards through the room's store, as another phone's does.

const ana = participantNamed('Ana', 0);
const ben = participantNamed('Ben', 1);
const cy = participantNamed('Cy', 2);

/**
 * The cards over a room holding lunch for `people`: a $12 burger no one has claimed, from the
 * room's own copy unless `copy` says it's this phone's saved one. `removeHere`
 * removes someone on this phone, as a person's page under People does.
 */
async function renderCards(people: readonly Participant[], copy: 'saved' | 'current' = 'current') {
  const store = storeHolding({
    meta: { title: 'Lunch', currency: 'USD' },
    participants: people,
    items: [{ name: 'Burger', eur: 12, claimedBy: [] }],
    copy,
  });
  const scheduler = fakeScheduler();
  let removeHere: ((id: ParticipantId) => void) | undefined;
  function Room() {
    const [removedHere, setRemovedHere] = useState<readonly ParticipantId[]>([]);
    removeHere = (id) => {
      setRemovedHere((removed) => [...removed, id]);
      store.removeParticipant(id);
    };
    return (
      <ParticipantCards
        snapshot={useReceiptStore(store)}
        removedHere={removedHere}
        scheduler={scheduler}
        frames={window}
      />
    );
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
    // The cards move as the view transition starts, which plays on after. Under load it would
    // still be playing as the next test records the whole page.
    await settled();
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

  it("plays nothing as a phone with a saved copy catches up, until the room's first answer", async () => {
    const { screen, store } = await renderCards([ana, ben], 'saved');

    const catchingUp = animationsWithin(SETTLES_MS);
    store.addParticipant('Cy');
    store.removeParticipant(ben.id);
    await expect
      .element(screen.getByRole('heading', { name: 'Ben', exact: true }))
      .not.toBeInTheDocument();
    store.setCopy('current');
    expect(await catchingUp).toStrictEqual([]);
    await expect.element(screen.getByRole('heading', { name: 'Cy', exact: true })).toBeVisible();

    const played = animationsWithin(SETTLES_MS);
    store.addParticipant('Dee');

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
  });

  it('holds changes while a sheet slides away, and not for a closed dialog left on the page', async () => {
    const { store } = await renderCards([ana, ben]);
    const sheet = openASheet();
    onTestFinished(sheet.close);
    sheet.leave();

    const whileLeaving = animationsWithin(SETTLES_MS);
    store.addParticipant('Cy');
    expect(await whileLeaving).toStrictEqual([]);

    const played = animationsWithin(SETTLES_MS);
    sheet.gone();

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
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

    // Recorded from before the tap, and on over a window that starts once the tap has landed and
    // the sheet has gone, however long the tap's round trip takes on a busy machine.
    const recording = recordAnimations();
    await userEvent.click(sheet.button);
    sheet.close();

    expect(await animationsWithin(SETTLES_MS)).toStrictEqual([]);
    expect(recording.stop()).toStrictEqual([]);
    expect(topOfCard('Cy')).toBe(cysTop);
  });
});
