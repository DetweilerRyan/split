/**
 * Installs `temporal-polyfill`'s global `Temporal` where the browser has none, which Safari and
 * every iOS browser lack, so browsers with `Temporal` never download it. Resolves once `Temporal`
 * is there, and rejects when the download fails, as a failed app chunk does.
 *
 * `app/RoomApp.tsx`'s loaders await it before importing any code that uses `Temporal`, and
 * `instrumentation-client.ts` starts it early. Import only `temporal-polyfill/global`, never its
 * ponyfill or `/implementation`: two `Temporal` implementations break `instanceof`.
 */
export async function loadTemporalPolyfill(
  global: object = globalThis,
  load: () => Promise<unknown> = () => import('temporal-polyfill/global'),
): Promise<void> {
  if ('Temporal' in global) return;
  await load();
}
