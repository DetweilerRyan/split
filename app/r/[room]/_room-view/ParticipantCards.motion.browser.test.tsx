import { assert, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { fades, moves } from '@/components/ui/deferred-until-rest/useDeferredUntilRest.testing';
import { SETTLES_MS } from '@/components/ui/page-rest/pageRest.motion.testing';
import { fakePageRest } from '@/components/ui/page-rest/pageRest.testing';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeHolding } from '@/sync/receiptStore.testing';
import { animationsWithin, viewTransitionsWithin } from '@/utils/animations.motion.testing';

import { ParticipantCards } from './ParticipantCards';
import { useReceiptStore } from './useReceiptStore';
import { fakeViewerLocale } from './viewerLocale.testing';

// What the screen writes itself of how each person's card moves (#397): the `<ViewTransition>` around
// it, and that a change to what someone owes plays nothing. How a list moves, and when, is
// useDeferredUntilRest's to test, in src/components/ui.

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
  const { wrapper } = fakeViewerLocale({ within: fakePageRest().wrapper });
  const screen = await render(<Room />, { wrapper });
  /** Where the top of the card headed `name` is on the screen now. */
  function topOfCard(name: string) {
    return screen.getByRole('heading', { name, exact: true }).element().getBoundingClientRect().top;
  }
  return { screen, store, topOfCard };
}

describe("each person's card", () => {
  it("fades in who joined and fades out who left as the room's answer changes a saved copy, and slides the cards below up", async () => {
    const { store, topOfCard } = await renderCards([ana, ben, cy], 'saved');
    const bensTop = topOfCard('Ben');

    const played = animationsWithin(SETTLES_MS);
    const transitions = viewTransitionsWithin(SETTLES_MS);
    store.addParticipant('Dee');
    store.removeParticipant(ben.id);
    store.setCopy('current');

    expect(fades(await played).toSorted()).toStrictEqual(['list-row-fade-in', 'list-row-fade-out']);
    // Cy's alone: Ana's stays where it is.
    expect(moves(await played)).toHaveLength(1);
    expect(await transitions).toBe(1);
    expect(topOfCard('Cy')).toBe(bensTop);
    expect(topOfCard('Dee')).toBeGreaterThan(bensTop);
  });

  it('changes what someone owes in place, playing nothing', async () => {
    const { screen, store } = await renderCards([ana, ben]);
    const [burger] = store.getSnapshot().items;
    assert(burger !== undefined);

    const played = animationsWithin(SETTLES_MS);
    const transitions = viewTransitionsWithin(SETTLES_MS);
    store.toggleClaim(burger.id, ana.id);

    await expect.element(screen.getByText('Items $12.00 · tips $0.00')).toBeVisible();
    expect(await played).toStrictEqual([]);
    expect(await transitions).toBe(0);
  });
});
