// What tests of `useDeferredUntilRest` share: a list of people with what changes it, and what a
// motion test reads of what the list plays, from the animations animations.motion.testing.ts
// records.

import { type ReactNode, ViewTransition, use, useSyncExternalStore } from 'react';
import { render } from 'vitest-browser-react';

import type { Played } from '@/utils/animations.testing';

import { useDeferredUntilRest } from './useDeferredUntilRest';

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

/** A guest's row. */
function GuestRow({
  guest: { id, owes },
  onTap,
}: {
  readonly guest: Guest;
  readonly onTap: (id: string) => void;
}) {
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

/**
 * The guests under a heading, or that there are none, drawn as useDeferredUntilRest.readme.md says.
 */
export function GuestList({
  guests: newest,
  onTap,
}: {
  readonly guests: readonly Guest[];
  readonly onTap: (id: string) => void;
}) {
  const shown = useDeferredUntilRest(newest);
  return (
    <section>
      {shown.length === 0 ? (
        <ViewTransition key="nobody" default="none" enter="list-row-enter" exit="list-row-exit">
          <p>No one’s here yet.</p>
        </ViewTransition>
      ) : (
        <ViewTransition key="guests" default="none" enter="list-row-enter" exit="list-row-exit">
          <h2>Who’s here</h2>
          <ul className="flex flex-col gap-2">
            {shown.map((guest) => (
              <ViewTransition
                key={guest.id}
                default="none"
                enter="list-row-enter"
                exit="list-row-exit"
                update="list-row-move"
              >
                <li>
                  <GuestRow guest={guest} onTap={onTap} />
                </li>
              </ViewTransition>
            ))}
          </ul>
        </ViewTransition>
      )}
    </section>
  );
}

/**
 * A list on the page, first of `first`: a button for each guest, drawn by `GuestList`. `show`
 * changes who's on it as the room's store does, from outside React, so it isn't a transition.
 * `beside` shows after it.
 */
export async function renderList(
  first: readonly Guest[],
  {
    wrapper,
    onTap = () => {},
    beside,
  }: {
    readonly wrapper: (props: { readonly children: ReactNode }) => ReactNode;
    readonly onTap?: ((id: string) => void) | undefined;
    readonly beside?: ReactNode | undefined;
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
  function Guests() {
    const listed = useSyncExternalStore(subscribe, () => items);
    return (
      <>
        <GuestList guests={listed} onTap={onTap} />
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
      screen
        .getByRole('listitem')
        .getByRole('button')
        .elements()
        .map((row) => row.getAttribute('aria-label')),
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
