import { useDeferredValue, useState } from 'react';

import { asLastSaid, nextDue } from './_shown-items/shownItems';
import { usePageRest } from './pageRest';

/**
 * Which items of a list to show now, given its `newest`, each with an `id` it always keeps. A change
 * to which are listed waits while the person touches or scrolls the page, or a sheet covers it, and
 * then comes in a transition, so a `<ViewTransition>` around each row plays it. What an item says comes
 * at once; one that has gone keeps what it last said until its row has.
 *
 * Give it items that stay the same objects until what they say changes, as the room's store does.
 * useShownItems.readme.md beside it says how to draw the rows.
 */
export function useShownItems<Item extends { readonly id: string }>(
  newest: readonly Item[],
): readonly Item[] {
  const atRest = usePageRest();
  const [due, setDue] = useState(newest);
  const listed = useDeferredValue(due);
  const next = nextDue(due, { newest, atRest, listed });
  if (next !== due) setDue(next);

  const [said, setSaid] = useState(newest);
  const shown = asLastSaid(listed, { newest, said });
  if (shown !== said) setSaid(shown);
  return shown;
}
