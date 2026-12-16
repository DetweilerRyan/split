import { describe, expect, it } from 'vitest';

import { PACKAGED_FONTS, isChecked, problems } from './check-packaged-fonts.ts';

describe('isChecked', () => {
  it.each([
    'app/index.css',
    'app/layout.tsx',
    'src/fonts.ts',
    'src/x.js',
    'src/x.jsx',
    'src/x.mjs',
    'src/x.mts',
  ])('reads %s', (file) => {
    expect(isChecked(file)).toBe(true);
  });

  it.each([PACKAGED_FONTS, 'app/favicon.ico', 'src/data/rates.json', 'app/README.md'])(
    'skips %s',
    (file) => {
      expect(isChecked(file)).toBe(false);
    },
  );
});

describe('problems', () => {
  it.each([
    ['a CSS @import', 'app/index.css', "@import '@fontsource/fraunces/600-italic.css';\n"],
    [
      "a CSS url() to a package's file",
      'app/index.css',
      "@font-face { src: url('../node_modules/@fontsource/fraunces/files/x.woff2'); }\n",
    ],
    [
      'a <link> to a package',
      'app/layout.tsx',
      '<link rel="stylesheet" href="/node_modules/@fontsource/fraunces/600-italic.css" />\n',
    ],
    ['an import', 'src/fonts.ts', "import '@fontsource/fraunces/600-italic.css';\n"],
    [
      'a variable package',
      'src/fonts.ts',
      "import '@fontsource-variable/fraunces/wght-italic.css';\n",
    ],
  ])('fails %s', (_way, file, text) => {
    expect(problems([{ file, text }])).toStrictEqual([
      `${file} names a Fontsource package. Only ${PACKAGED_FONTS} may load them, for browser ` +
        "tests and stories; the app loads app/fonts.ts's fonts (docs/engineering/dependency-direction.md).",
    ]);
  });

  it('passes app/packagedFonts.ts importing the packages', () => {
    expect(
      problems([{ file: PACKAGED_FONTS, text: "import '@fontsource/fraunces/600-italic.css';\n" }]),
    ).toStrictEqual([]);
  });

  it('passes files that name no Fontsource package, such as Google Fonts or a font family', () => {
    expect(
      problems([
        { file: 'app/fonts.ts', text: "export const s = 'https://fonts.googleapis.com/css2';\n" },
        { file: 'app/index.css', text: "--font-sans: 'Plus Jakarta Sans', sans-serif;\n" },
        { file: 'src/x.ts', text: "import { y } from '@/fontsource/y';\n" },
      ]),
    ).toStrictEqual([]);
  });
});
