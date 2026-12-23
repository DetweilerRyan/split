import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { SETTLES_MS } from '@/components/ui/pageRest.motion.testing';
import { fakePageRest } from '@/components/ui/pageRest.testing';
import { fades, moves } from '@/components/ui/useShownItems.testing';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { animationsWithin } from '@/utils/animations.motion.testing';

import { ParticipantCards } from './ParticipantCards';
import { useReceiptStore } from './useReceiptStore';
import { fakeViewerLocale } from './viewerLocale.testing';

// What only a browser shows of each person's card as others join and leave (#397): what a change
// from the room's store plays, and that a change to what someone owes plays nothing. How a list
// moves, and when, is useShownItems's to test, in src/components/ui.

const ana = participantNamed('Ana', 0);
const ben = participantNamed('Ben', 1);
const cy = participantNamed('Cy', 2);

/**
 * The cards over a room holding lunch for `people`: a $12 burger no one has claimed, from the
 * room's own copy unless `copy` says it's this phone's saved one.
 */
async function renderCards(people: readonly Participant[], copy: 'saved' | 'current' = 'current') {
  const store = storeHolding({
    meta: { title: 'Lunch', currency: 'USD' },
    participants: people,
    items: [{ name: 'Burger', eur: 12, claimedBy: [] }],
    copy,
  });
  function Room() {
    return <ParticipantCards snapshot={useReceiptStore(store)} />;
  }
  const page = fakePageRest();
  const { wrapper } = fakeViewerLocale({ within: page.wrapper });
  const screen = await render(<Room />, { wrapper });
  /** Where the top of the card headed `name` is on the screen now. */
  function topOfCard(name: string) {
    return screen.getByRole('heading', { name, exact: true }).element().getBoundingClientRect().top;
  }
  return { screen, store, page, topOfCard };
}

describe("each person's card", () => {
  it('fades in the card of someone another phone adds, and moves no other', async () => {
    const { store, topOfCard } = await renderCards([ana, ben]);
    const bensTop = topOfCard('Ben');

    const played = animationsWithin(SETTLES_MS);
    store.addParticipant('Cy');

    expect(fades(await played)).toStrictEqual(['list-row-fade-in']);
    expect(moves(await played)).toStrictEqual([]);
    expect(topOfCard('Ben')).toBe(bensTop);
  });

  it('fades out the card of someone removed from the middle, and slides those below up', async () => {
    const { store, topOfCard } = await renderCards([ana, ben, cy]);
    const bensTop = topOfCard('Ben');

    const played = animationsWithin(SETTLES_MS);
    store.removeParticipant(ben.id);

    expect(fades(await played)).toStrictEqual(['list-row-fade-out']);
    expect(moves(await played)).toHaveLength(1);
    expect(topOfCard('Cy')).toBe(bensTop);
  });

  it('changes what someone owes in place, playing nothing', async () => {
    const { screen, store } = await renderCards([ana, ben]);
    const [burger] = store.getSnapshot().items;
    assert(burger !== undefined);
    const starting = vi.spyOn(document, 'startViewTransition');
    onTestFinished(() => starting.mockRestore());

    const played = animationsWithin(SETTLES_MS);
    store.toggleClaim(burger.id, ana.id);

    await expect.element(screen.getByText('Items $12.00 · tips $0.00')).toBeVisible();
    expect(await played).toStrictEqual([]);
    expect(starting).not.toHaveBeenCalled();
  });

  it("plays what the room's first answer changes in a saved copy, together, once the page is at rest", async () => {
    const { store, page, topOfCard } = await renderCards([ana, ben, cy], 'saved');
    const bensTop = topOfCard('Ben');
    const starting = vi.spyOn(document, 'startViewTransition');
    onTestFinished(() => starting.mockRestore());
    page.touched();

    const whileTouched = animationsWithin(SETTLES_MS);
    // Someone joined and Ben left since this phone last had the room.
    store.addParticipant('Dee');
    store.removeParticipant(ben.id);
    store.setCopy('current');
    expect(await whileTouched).toStrictEqual([]);
    expect(topOfCard('Ben')).toBe(bensTop);
    const played = animationsWithin(SETTLES_MS);
    page.letGo();

    expect(fades(await played).toSorted()).toStrictEqual(['list-row-fade-in', 'list-row-fade-out']);
    expect(starting).toHaveBeenCalledOnce();
    expect(topOfCard('Cy')).toBe(bensTop);
    expect(topOfCard('Dee')).toBeGreaterThan(bensTop);
  });
});
