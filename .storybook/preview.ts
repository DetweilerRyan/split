// What every story renders with: the app's stylesheet and fonts, the App Router's stubs, the app's
// polyfill, its tap guard, a `userEvent` that waits for it, whether the page is at rest, a phone's
// viewport and the accessibility check. docs/engineering/stories.md says how stories are written.

import type { Preview } from '@storybook/nextjs-vite';
import { createElement, type ReactNode, useEffect } from 'react';

import { PageRestContext, createPageRest } from '@/components/ui/page-rest/pageRest';
import { installTapGuard } from '@/components/ui/tapGuard';
import { loadTemporalPolyfill } from '@/polyfills/temporal';
import { createScheduler } from '@/utils/scheduler';

import { packagedFontsLoaded } from '../app/packagedFonts';
import { storyUserEvent } from './storyUserEvent';

import '../app/index.css';

/**
 * Guards the story's taps while it shows, as the room's root guards the room's: installed once the
 * story has first rendered, so what it shows then takes a tap at once, and what appears or moves
 * later waits (src/components/ui/tapGuard.readme.md).
 */
function TapGuarded({ children }: { readonly children: ReactNode }) {
  useEffect(() => installTapGuard(window, createScheduler(window)).stop, []);
  return children;
}

/**
 * Tells a story's lists when the page is at rest, as the room's root tells the room's
 * (src/components/ui/page-rest/README.md).
 */
const pageRest = createPageRest(document, createScheduler(window));

const preview: Preview = {
  // In place of the one Storybook's own loader gave the story, which has run by now.
  beforeEach: (context) => {
    context.userEvent = storyUserEvent(createScheduler(window));
  },
  decorators: [
    (Story) =>
      createElement(
        PageRestContext,
        { value: pageRest },
        createElement(TapGuarded, null, createElement(Story)),
      ),
  ],
  parameters: {
    // Stubs next/navigation and next/link as the App Router's, which the app uses.
    nextjs: { appDirectory: true },
    // An axe violation fails the story's test, and shows in the Accessibility panel.
    a11y: { test: 'error' },
    // The app is designed for phones first, so stories open at a phone's width. The toolbar's
    // viewport menu switches to a small phone or a desktop.
    viewport: {
      options: {
        phone: {
          name: 'Phone (390px)',
          styles: { width: '390px', height: '844px' },
          type: 'mobile',
        },
        smallPhone: {
          name: 'Small phone (320px)',
          styles: { width: '320px', height: '568px' },
          type: 'mobile',
        },
        desktop: {
          name: 'Desktop (1280px)',
          styles: { width: '1280px', height: '800px' },
          type: 'desktop',
        },
      },
    },
  },
  initialGlobals: { viewport: { value: 'phone', isRotated: false } },
  // Safari has no Temporal yet, so each story waits for the polyfill instrumentation-client.ts
  // loads for the app. It waits for the app's fonts too, so a story's play can't measure a fallback.
  loaders: [
    async () => {
      await Promise.all([loadTemporalPolyfill(), packagedFontsLoaded(document.fonts)]);
      return {};
    },
  ],
};

export default preview;
