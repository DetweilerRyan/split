// The Google Fonts stylesheet the app's fonts come from, and the hosts it loads from.
// app/layout.tsx links them on every page. Browser tests and stories load the same weights and
// styles from packages instead, in app/packagedFonts.ts; change the two together.
// app/index.css's @theme names the families.
export const fontStylesheet =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700&family=Fraunces:ital,wght@1,600&display=swap';

/** The stylesheet's host, and the host its font files load from, which needs CORS. */
export const fontHosts = {
  stylesheet: 'https://fonts.googleapis.com',
  files: 'https://fonts.gstatic.com',
} as const;
