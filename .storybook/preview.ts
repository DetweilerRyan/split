// What every story renders with: the app's stylesheet, the App Router's stubs, the Temporal
// polyfill and the accessibility check. docs/engineering/stories.md says how stories are written.
import type { Preview } from '@storybook/nextjs-vite';
import { loadTemporalPolyfill } from '../src/polyfills/temporal';
import '../app/index.css';

const preview: Preview = {
  parameters: {
    // Stubs next/navigation and next/link as the App Router's, which the app uses.
    nextjs: { appDirectory: true },
    // An axe violation fails the story's test, and shows in the Accessibility panel.
    a11y: { test: 'error' },
  },
  // Safari has no Temporal yet, so each story waits for the polyfill, as app/RoomApp.tsx does.
  loaders: [
    async () => {
      await loadTemporalPolyfill();
      return {};
    },
  ],
};

export default preview;
