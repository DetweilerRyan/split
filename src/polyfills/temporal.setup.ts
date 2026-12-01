// The `polyfill` test project's setup (vitest.config.ts): it swaps Node's built-in `Temporal` for
// temporal-polyfill's, so the unit tests it reruns also run against the implementation iPhones
// get.
// The polyfill installs itself only where `Temporal` is missing, so the built-in one goes first,
// and the polyfill is imported dynamically, after that, since a static import would run before.
const builtIn = globalThis.Temporal;
Reflect.deleteProperty(globalThis, 'Temporal');
await import('temporal-polyfill/global');
if (globalThis.Temporal === builtIn) {
  throw new Error(
    "temporal-polyfill didn't replace Node's Temporal, so this project tests nothing.",
  );
}

// A module, so the top-level await above is allowed.
export {};
