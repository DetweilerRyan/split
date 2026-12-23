import { type ReactNode, ViewTransition, useDeferredValue, useEffect, useState } from 'react';

import { nextDue } from './_animated-list/whenToShow';
import { usePageRest } from './pageRest';

type AnimatedListProps<Item extends { readonly id: string }> = {
  /** The list's element. Each row is a `<li>` in a `ul`, or a `<div>` in a `div`. */
  readonly as: 'ul' | 'div';
  /** Styles for the list's element, which lays its rows out. */
  readonly className?: string;
  /** What to list, in order, each with an `id` of its own that it always keeps. */
  readonly items: readonly Item[];
  /** Draws an item, in its row. An item that has just gone is drawn as it last was. */
  readonly renderItem: (item: Item) => ReactNode;
  /** What shows above the rows while there are any, such as their heading. */
  readonly heading?: ReactNode;
  /** What shows in place of the heading and the rows while there are none. */
  readonly whenEmpty: ReactNode;
};

/**
 * A list whose rows come, go and move with a view transition: one added fades in, one removed fades
 * out, and those that move slide. It first shows playing nothing. A change to what's listed waits
 * until the page is at rest, so no row moves under a finger. What a row says changes at once.
 * AnimatedList.readme.md beside it says how to use it, and what a composition root provides it.
 */
export function AnimatedList<Item extends { readonly id: string }>({
  as: List,
  className,
  items,
  renderItem,
  heading,
  whenEmpty,
}: AnimatedListProps<Item>) {
  const rows = useRows(items);
  const latest = new Map(items.map((item) => [item.id, item]));
  const empty = rows.length === 0;
  // The list stays on the page while it's empty, since React fades a row in only in a list already
  // there. What shows above it follows the rows shown, not `items`, so it moves none that wait.
  return (
    <>
      {empty ? whenEmpty : heading}
      <List aria-hidden={empty || undefined} className={className}>
        {rows.map((row) => (
          <ViewTransition
            key={row.id}
            default="none"
            enter="list-row-enter"
            exit="list-row-exit"
            update="list-row-move"
          >
            <Row
              as={List === 'ul' ? 'li' : 'div'}
              item={latest.get(row.id)}
              listed={row}
              renderItem={renderItem}
            />
          </ViewTransition>
        ))}
      </List>
    </>
  );
}

/**
 * The items whose rows show, as `nextDue` says when: at first, all of them. A change that's due
 * reaches them through `useDeferredValue`, since only a transition animates a `<ViewTransition>`,
 * and a change from outside React, such as from a store, isn't one. While one plays, React waits,
 * and plays what comes meanwhile together.
 */
function useRows<Item extends { readonly id: string }>(items: readonly Item[]): readonly Item[] {
  const pageRest = usePageRest();
  const [atRest, setAtRest] = useState(true);
  useEffect(() => pageRest.follow(setAtRest), [pageRest]);
  const [due, setDue] = useState(items);
  const shows = useDeferredValue(due);
  const next = nextDue(due, { items, atRest, shows });
  if (next !== due) setDue(next);
  return shows;
}

type RowProps<Item> = {
  readonly as: 'li' | 'div';
  /** The item as it is now, or `undefined` once it's no longer listed. */
  readonly item: Item | undefined;
  /** The item as it was when its row was listed. */
  readonly listed: Item;
  readonly renderItem: (item: Item) => ReactNode;
};

/**
 * An item's row, which keeps it as it last was, so one that has gone fades out, or waits to, saying
 * what it said. React counts a rounded element beside one that moved as changed, since it may clip
 * what it holds, so what React measures is this square box. It also counts a row rendered again in
 * a transition as changed, so nothing here is made anew while the item and `renderItem` stay as
 * they are.
 */
function Row<Item>({ as: Box, item, listed, renderItem }: RowProps<Item>) {
  const [last, setLast] = useState(item ?? listed);
  if (item !== undefined && item !== last) setLast(item);
  return <Box>{renderItem(last)}</Box>;
}
