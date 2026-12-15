// The viewer's locale and time zone, which the room's composition root reads from the browser,
// parses, and provides through `ViewerLocaleContext`. A component that writes a number, an amount
// or a time reads them with `useViewerLocale`, so nothing below the root reads the runtime's (#300).

import { createContext, use } from 'react';

import type { Locale, TimeZone } from '@/domain/locale/locale';

/** The locale numbers and dates are written in, and the time zone times are shown in. */
export type ViewerLocale = { readonly locale: Locale; readonly timeZone: TimeZone };

/**
 * The viewer's locale and time zone, which a composition root provides. It has no working default:
 * a default would be some machine's, which is what the root is there to replace, so
 * `useViewerLocale` throws without a provider.
 */
export const ViewerLocaleContext = createContext<ViewerLocale | null>(null);

/** The viewer's locale and time zone, from the nearest `ViewerLocaleContext`. */
export function useViewerLocale(): ViewerLocale {
  const viewer = use(ViewerLocaleContext);
  if (viewer === null) {
    throw new Error(
      'No ViewerLocaleContext provider gave this component the locale and time zone. Provide them from the composition root, such as RoomView.root.tsx, or a fake in a test or a story.',
    );
  }
  return viewer;
}
