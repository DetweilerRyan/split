// The commands vitest.config.ts gives the `browser` project's tests, through `commands` from
// `vitest/browser`.
export {};

declare module 'vitest/browser' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Only an interface merges with Vitest's declaration of the commands.
  interface BrowserCommands {
    /** Turns the browser's reduced-motion setting on, or back off. */
    readonly emulateReducedMotion: (reduce: boolean) => Promise<void>;
  }
}
