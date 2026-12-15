import type { ReactNode } from 'react';

import { testLocale, testTimeZone } from '@/domain/locale/locale.testing';

import { ViewerLocaleContext } from './viewerLocale';

/** A wrapper a test renders a component in, such as a fake's, which provides a context. */
type Wrapper = (props: { readonly children: ReactNode }) => ReactNode;

/**
 * A fixed locale and time zone, `en-US` and `UTC` unless a test names others, in place of the
 * browser's. `wrapper` provides them to the component a test or a story renders, inside `within`
 * when a test names another wrapper it needs, such as the page's hiding.
 */
export function fakeViewerLocale({
  locale = 'en-US',
  timeZone = 'UTC',
  within,
}: { readonly locale?: string; readonly timeZone?: string; readonly within?: Wrapper } = {}) {
  const viewer = { locale: testLocale(locale), timeZone: testTimeZone(timeZone) };
  const Within = within;
  return {
    ...viewer,
    wrapper: ({ children }: { readonly children: ReactNode }) => {
      const provided = <ViewerLocaleContext value={viewer}>{children}</ViewerLocaleContext>;
      return Within === undefined ? provided : <Within>{provided}</Within>;
    },
  };
}
