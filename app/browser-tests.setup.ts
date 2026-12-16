// The browser and motion projects' setup: loads the app's stylesheet and fonts before every
// component and hook test, so visibility and measurements in a test reflect the app's real styles.
// vitest.config.ts runs it; tests don't import the stylesheet or fonts themselves.

import { packagedFontsLoaded } from './packagedFonts';

import './index.css';

await packagedFontsLoaded(document.fonts);
