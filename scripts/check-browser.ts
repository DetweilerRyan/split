// Launches each headless browser the browser test projects use, Chromium and WebKit, and renders a
// page in it, so setup can report a broken browser instead of leaving it for a test to fail on. Run
// by scripts/prepare-dependencies.sh; exits 1 with Playwright's error when a browser can't start.

import { type BrowserType, chromium, webkit } from 'playwright';

const marker = 'splitsmart-browser-check';

/** Launches `browserType` and renders a page in it, and throws if either fails. */
async function renderPage(browserType: BrowserType) {
  const browser = await browserType.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<p>${marker}</p>`);
    if ((await page.textContent('p')) !== marker) throw new Error('the page did not render');
  } finally {
    await browser.close();
  }
}

for (const [name, browserType] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
] as const) {
  try {
    await renderPage(browserType);
    console.log(`Headless ${name} launched and rendered a page.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Headless ${name} did not launch: ${message.split('\n')[0]}`);
    process.exitCode = 1;
  }
}
