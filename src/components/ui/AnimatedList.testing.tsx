// What tests of an `AnimatedList` share: a list of people with what changes it, and what a motion
// test reads of what the list plays, from the animations animations.motion.testing.ts records.

import { type ReactNode, use, useSyncExternalStore } from 'react';
import { render } from 'vitest-browser-react';

import type { Played } from '@/utils/animations.testing';

import { AnimatedList } from './AnimatedList';

/** The names of the animations `played` that faded a row in or out. */
export function fades(played: readonly Played[]) {
  return played.map(({ name }) => name).filter((name) => name.startsWith('list-row-fade'));
}

/** The animations `played` that moved a row, which the browser makes for a view transition. */
export function moves(played: readonly Played[]) {
  return played.filter(({ name }) => name.startsWith('-ua-view-transition-group-anim'));
}

/** Someone listed, and what their row says of what they owe. */
export type Guest = { readonly id: string; readonly owes: string };

/** A guest of each of `ids`, who owes nothing. */
export function guests(...ids: readonly string[]): readonly Guest[] {
  return ids.map((id) => ({ id, owes: '$0' }));
}

/** More guests than a phone's screen shows, `Guest 1` to `Guest 14`, but `gone`. */
export function manyGuests(...gone: readonly string[]) {
  const ids = Array.from({ length: 14 }, (_, index) => `Guest ${index + 1}`);
  return guests(...ids.filter((id) => !gone.includes(id)));
}

/**
 * A list on the page, first of `first`: a button for each guest, under a heading. `show` changes who's
 * on it as the room's store does, from outside React, so it isn't a transition. `beside` shows after
 * it.
 */
export async function renderList(
  first: readonly Guest[],
  {
    wrapper,
    onTap = () => {},
    beside,
  }: {
    readonly wrapper: (props: { readonly children: ReactNode }) => ReactNode;
    readonly onTap?: (id: string) => void;
    readonly beside?: ReactNode;
  },
) {
  let items = first;
  const readers = new Set<() => void>();
  function subscribe(changed: () => void) {
    readers.add(changed);
    return () => {
      readers.delete(changed);
    };
  }
  function row({ id, owes }: Guest) {
    return (
      <button
        type="button"
        aria-label={id}
        className="min-h-14 w-full rounded-2xl border"
        onClick={() => onTap(id)}
      >
        {id} owes {owes}
      </button>
    );
  }
  function Guests() {
    const listed = useSyncExternalStore(subscribe, () => items);
    return (
      <>
        <AnimatedList
          as="ul"
          className="flex flex-col gap-2"
          items={listed}
          heading={<h2>Who’s here</h2>}
          whenEmpty={<p>No one’s here yet.</p>}
          renderItem={row}
        />
        {beside}
      </>
    );
  }
  const screen = await render(<Guests />, { wrapper });
  function rowOf(id: string) {
    return screen.getByRole('button', { name: id, exact: true });
  }
  return {
    screen,
    rowOf,
    /** The rows on the page, in order, by who each is. */
    listed: () =>
      [...screen.container.querySelectorAll('li button')].map((row) =>
        row.getAttribute('aria-label'),
      ),
    /** Where the top of the row of `id` is on the screen now. */
    topOf: (id: string) => rowOf(id).element().getBoundingClientRect().top,
    show: (next: readonly Guest[]) => {
      items = next;
      readers.forEach((changed) => changed());
    },
  };
}

/** What suspends until `open`, as a screen still loading does, and then shows what it holds. */
export function opening() {
  let resolve: ((opened: null) => void) | undefined;
  const opened = new Promise<null>((done) => {
    resolve = done;
  });
  function Opening({ children }: { readonly children: ReactNode }) {
    use(opened);
    return children;
  }
  return { Opening, open: () => resolve?.(null) };
}
