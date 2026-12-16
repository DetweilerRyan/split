// What every story renders with: the app's stylesheet and fonts, the App Router's stubs, the app's
// polyfill, a phone's viewport and the accessibility check. docs/engineering/stories.md says how
// stories are written.

import type { Preview } from '@storybook/nextjs-vite';

import { loadTemporalPolyfill } from '@/polyfills/temporal';

import { packagedFontsLoaded } from '../app/packagedFonts';

import '../app/index.css';

const preview: Preview = {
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
