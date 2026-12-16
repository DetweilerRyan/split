// The app's fonts, from the Fontsource packages' CSS. app/layout.tsx loads them on every page, and
// browser tests and stories load the same module, so all three draw the same files (#434).
// app/index.css's @theme names the families. Each stylesheet declares a face per subset, with its
// unicode-range, so a browser downloads only the subsets a page's text needs.

import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/fraunces/600-italic.css';

/**
 * Each face the imports above declare, as `family weight style`. Change it with them: a browser test
 * checks that the page's fonts hold these faces and no others.
 */
export const packagedFaces = [
  'Plus Jakarta Sans 400 normal',
  'Plus Jakarta Sans 500 normal',
  'Plus Jakarta Sans 600 normal',
  'Plus Jakarta Sans 700 normal',
  'Plus Jakarta Sans 800 normal',
  'JetBrains Mono 500 normal',
  'JetBrains Mono 600 normal',
  'JetBrains Mono 700 normal',
  'Fraunces 600 italic',
] as const;

/** The families the imports above declare, as app/index.css names them. */
export const packagedFamilies = ['Plus Jakarta Sans', 'JetBrains Mono', 'Fraunces'] as const;

/** A family's name without the quotes a browser or a stylesheet keeps around it. */
export function unquoted(family: string): string {
  return family.replaceAll(/["']/gu, '').trim();
}

/**
 * Resolves once every face of `packagedFamilies` has loaded, so nothing measures a fallback. A
 * browser loads a face only when text first needs it, so waiting for `fonts.ready` alone would
 * miss the faces no text has used yet. For tests and stories; the app lets each face load when its
 * text needs it.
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
