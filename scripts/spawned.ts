// What the scripts that run another program do when `spawnSync` couldn't start it. Node runs this
// as TypeScript by stripping the types, so use only syntax that erases: no enums, namespaces or
// parameter properties.

/**
 * Throws when `error`, the `error` that `spawnSync` gave for `program`, says it couldn't start,
 * naming the program and keeping `error` as its `cause`.
 */
export function requireStarted(program: string, error: Readonly<Error> | undefined): void {
  if (error !== undefined) {
    throw new Error(`Couldn't run ${program}: ${error.message}`, { cause: error });
  }
}
