// What an actor remembers between steps, kept apart from the actor so that any Screenplay can use
// it. oxCrap's folder imports nothing from outside it, so the end-to-end Screenplay imports this
// one rather than the other way round. It knows nothing of either Screenplay's tasks or questions.

/** What an actor remembers between steps, under each of the keys of `N`. */
export type Memory<N> = {
  readonly remember: <K extends keyof N>(key: K, value: N[K]) => void;
  /** What the actor remembers under `key`; throws when they remember nothing there. */
  readonly recall: <K extends keyof N>(key: K) => N[K];
  readonly has: (key: keyof N) => boolean;
};

/** An empty memory for the actor called `name`, who is named when a recall finds nothing. */
export function createMemory<N>(name: string): Memory<N> {
  const notes = new Map<keyof N, N[keyof N]>();
  return {
    remember: (key, value) => {
      notes.set(key, value);
    },
    recall: (key) => {
      if (!notes.has(key)) throw new Error(`${name} doesn't remember a ${String(key)}.`);
      return notes.get(key) as N[typeof key];
    },
    has: (key) => notes.has(key),
  };
}
