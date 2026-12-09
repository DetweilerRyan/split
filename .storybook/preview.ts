// What every story renders with: the app's stylesheet, the App Router's stubs, the app's
// polyfills, a phone's viewport and the accessibility check. docs/engineering/stories.md says how
// stories are written.
import type { Preview } from '@storybook/nextjs-vite';
import { loadDialogClosedByPolyfill } from '../src/polyfills/dialogClosedBy';
import { loadTemporalPolyfill } from '../src/polyfills/temporal';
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
  // Safari has neither Temporal nor `<dialog closedby>` yet, so each story waits for the polyfills
  // instrumentation-client.ts loads for the app.
  loaders: [
    async () => {
      await Promise.all([loadTemporalPolyfill(), loadDialogClosedByPolyfill()]);
      return {};
    },
  ],
};

export default preview;
