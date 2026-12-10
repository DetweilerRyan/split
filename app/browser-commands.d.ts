// The commands vitest.config.ts gives the `browser` project's tests, through `commands` from
// `vitest/browser`.
export {};

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Turns the browser's reduced-motion setting on, or back off. */
    readonly emulateReducedMotion: (reduce: boolean) => Promise<void>;
  }
}
