import presence from '@convex-dev/presence/convex.config.js';
import { defineApp } from 'convex/server';

// The Convex components this app uses, each of which keeps tables of its own.
const app = defineApp();
app.use(presence);

export default app;
