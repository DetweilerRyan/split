// Next.js runs this in the browser before the app's own code. See
// node_modules/next/dist/docs/01-app/02-guides/analytics.md.
import { loadDialogClosedByPolyfill } from './src/polyfills/dialogClosedBy';
import { loadTemporalPolyfill } from './src/polyfills/temporal';

void loadDialogClosedByPolyfill();
// Starts the Temporal polyfill's download while the page hydrates. app/RoomApp.root.tsx's loaders
// await it before any app code runs, and report a failed download, so it's ignored here.
void loadTemporalPolyfill().catch(() => undefined);
