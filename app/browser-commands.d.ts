// The commands vitest.config.ts gives the `browser` and `motion` projects' tests, through `commands` from
// `vitest/browser`.
export {};

// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types its browser commands by augmenting `vitest/browser`; this adds only a command that takes and returns no type of ours.
declare module 'vitest/browser' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Only an interface merges with Vitest's declaration of the commands.
  interface BrowserCommands {
    /** Turns the browser's reduced-motion setting on, or back off. */
    readonly emulateReducedMotion: (reduce: boolean) => Promise<void>;
  }
}
