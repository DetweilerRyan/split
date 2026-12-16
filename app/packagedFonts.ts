// The app's fonts from the Fontsource packages, for browser tests and stories, which render
// without app/layout.tsx and stay offline. Each weight and style matches one app/fonts.ts asks
// Google Fonts for, so text measures as it does in the app (#422). The app itself still loads
// app/fonts.ts's stylesheet.

import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/fraunces/600-italic.css';

/** The families the imports above declare, as app/index.css names them. */
export const packagedFamilies = ['Plus Jakarta Sans', 'JetBrains Mono', 'Fraunces'] as const;

/** A face's family without the quotes some browsers keep around it. */
export function unquoted(family: string): string {
  return family.replaceAll('"', '').trim();
}

/**
 * Resolves once every face of `packagedFamilies` has loaded, so nothing measures a fallback. A
 * browser loads a face only when text first needs it, so waiting for `fonts.ready` alone would
 * miss the faces no text has used yet.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's font set, whose faces it loads, which a readonly type can't describe.
export async function packagedFontsLoaded(fonts: FontFaceSet): Promise<void> {
  const ours: ReadonlySet<string> = new Set(packagedFamilies);
  await Promise.all(
    Array.from(fonts)
      .filter(({ family }) => ours.has(unquoted(family)))
      .map(async (face) => face.load()),
  );
  await fonts.ready;
}
