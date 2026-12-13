/**
 * Installs `temporal-polyfill`'s global `Temporal` where the browser has none, and resolves once it's
 * there. temporal.readme.md says who loads it, and the rules for using it.
 */
export async function loadTemporalPolyfill(
  global: object = globalThis,
  load: () => Promise<unknown> = () => import('temporal-polyfill/global'),
): Promise<void> {
  if ('Temporal' in global) return;
  await load();
}
