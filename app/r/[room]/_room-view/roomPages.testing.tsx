import { useSyncExternalStore } from 'react';

import type { PagePlace, PagePlaces } from './pagePlace';
import type { RoomViewDeps } from './RoomView';

/**
 * The browser's history of one tab, faked, starting at `path`: what the room's `navigation` moves
 * through, as `window.history` does, and Back in the browser, `goBack`. `usePath` follows the path
 * shown, as `usePathname` does.
 */
export function fakeHistory(path: string) {
  let entries: readonly string[] = [path];
  let at = 0;
  const listeners = new Set<() => void>();
  function moved(to: readonly string[], index: number) {
    entries = to;
    at = index;
    for (const listener of listeners) listener();
  }
  function shown() {
    return entries[at] ?? path;
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  const navigation: RoomViewDeps['navigation'] = {
    push: (to) => moved([...entries.slice(0, at + 1), to], at + 1),
    replace: (to) => moved([...entries.slice(0, at), to, ...entries.slice(at + 1)], at),
    back: () => moved(entries, Math.max(at - 1, 0)),
  };
  return {
    navigation,
    /** The path shown, as the address bar has it. */
    shown,
    /** The paths in the history, up to the one shown, as the browser's Back would go through them. */
    behind: () => entries.slice(0, at + 1),
    /** Goes back, as the browser's own Back does. */
    goBack: navigation.back,
    /** The path shown, following it as `usePathname` does. */
    usePath: () => useSyncExternalStore(subscribe, shown),
  };
}

/** Where the page was, faked: it keeps nothing, and records each place it's asked to return to. */
export function fakePagePlace() {
  const restored: PagePlace[] = [];
  let toTop = 0;
  let saved = 0;
  const places: PagePlaces = {
    save: () => {
      saved += 1;
      return { scrollY: saved * 100, focused: null };
    },
    restore: (place) => {
      restored.push(place);
    },
    toTop: () => {
      toTop += 1;
    },
  };
  return {
    places,
    /** Each place the room returned to, each saved at 100px further down than the one before. */
    restored: () => restored,
    /** How many times a page started at its top. */
    toTop: () => toTop,
  };
}
