// The commands vitest.config.ts gives the `browser` and `motion` projects' tests, through `commands` from
// `vitest/browser`.
export {};

// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types its browser commands by augmenting `vitest/browser`; this adds only commands that take and return no type of ours.
declare module 'vitest/browser' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Only an interface merges with Vitest's declaration of the commands.
  interface BrowserCommands {
    /** Turns the browser's reduced-motion setting on, or back off. */
    readonly emulateReducedMotion: (reduce: boolean) => Promise<void>;
    /**
     * Holds `key` down as a keyboard repeats it: a press, then `repeats` repeats, the first 500 ms
     * after it and each after that 33 ms after the last, then lets it go. `key` is a key's name, as Playwright's keyboard takes it.
     */
    readonly holdKey: (key: string, repeats: number) => Promise<void>;
  }
}
