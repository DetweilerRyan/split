# Error handling

How SplitSmart's code decides what to do when something goes wrong. Each principle says how to decide. More will go here as they're decided.

## Fail fast

Stop work that can't succeed as soon as something can tell, and visibly, rather than carry on in a state that only looks fine.

- **Apply it to the app's own setup:**
  - its build;
  - its settings;
  - the services it can't work without, such as a database that holds all its data.

  Data from people or other versions of the app follows [Types and schemas](types-and-schemas.md#values-with-rules) instead, which reads what doesn't decode leniently.

- **Degrade instead when the app can do its job without a service,** such as one that only adds suggestions. Show the person that it has.

- **Check what a task needs before it changes anything,** such as a payment key before saving an order. A task that fails then leaves nothing half-made.
- **Stop at the earliest point that can tell:** the build, then the request, then the call that fails. [Deployment](deployment.md#the-environments-variables) says how this applies to a deploy's settings.
- **When only a request can tell, answer it with an error,** and log what's wrong. Word both as [Error classes and messages](#error-classes-and-messages) says, and log as [Observability](observability.md#server-logs) says.
- **Let a failure reach someone who can fix it.** Never catch an error only to carry on: log it, answer with it, show it, or throw it on.
- **Give a setting a default only when the app works fully without it,** such as a page size.

## Error classes and messages

Which errors get a class of their own, and what an error carries and says. These rules cover all the repository's code. [In `scripts/`](#in-scripts) says where the dev tools differ.

### When to define a class

- **Define an error class only when either holds:**
  - a caller handles it differently from other errors, telling it apart with `instanceof`;
  - its values are worth grouping or filtering on once it reaches a log.
- **Otherwise throw a plain `Error`,** with `cause` when it wraps a caught error. Wrong: a class for every error about a value, which no caller checks for and no log groups on.

### What a class carries

- **Give it a fixed `name`, its class's name,** as `override readonly name = 'SeatTakenError'`. A log groups errors by it.
- **Keep each value it's about in a private field, behind a getter,** so assigning to the value fails at runtime. A `readonly` field alone is only checked by TypeScript.
- **Take the values in the constructor.**
- **Build the message in the constructor, from those values.**
- **Pass on `cause` whenever it wraps a caught error,** a library's included, so its stack survives. An error that wraps nothing has none. Wrong: catching a library's error and throwing your own without it.

```ts
// Wrong: TypeScript alone keeps `seat` read-only, the name is "Error", the message hides the seat,
// and it can't keep what it caught.
export class SeatTakenError extends Error {
  readonly seat: string;
  constructor(seat: string) {
    super('That seat is taken.');
    this.seat = seat;
  }
}

// Right: a fixed name, a value that can't be reassigned, its value in the message, and `cause`.
export class SeatTakenError extends Error {
  override readonly name = 'SeatTakenError';
  readonly #seat: string;

  constructor(seat: string, options?: Readonly<ErrorOptions>) {
    super(`Seat "${seat}" is already taken.`, options);
    this.#seat = seat;
  }

  get seat(): string {
    return this.#seat;
  }
}
```

### What its message says

Serves [_deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour), since an error is part of a module's interface.

- **Say what went wrong, naming each value in quotes,** such as `Could not read the fare table "summer".`
- **Quote a value someone outside the app chose with [`quoted`](../../src/utils/quoted.ts),** which cuts a long one and gives its length. Such a value is what a caller, a request or another service sent, before anything has limited its length. Where its length is what's wrong, give the length alone.
- **Say what to do only where a person, an agent or the screen acts on the error.** A route's answer and an MCP tool's error are such places; an unexpected failure that wraps a `cause` may say only what went wrong.

```ts
// Wrong: an unexpected failure told what to do, though nothing acts on it.
throw new Error('Could not read the fare table. Try again later.', { cause });

// Right: what went wrong, with its value, and what it caught.
throw new Error('Could not read the fare table "summer".', { cause });

// Wrong: a name from a request, written to the log whole, however long it is.
throw new Error(`Could not read the fare table "${name}".`);

// Right: the same name, cut if it's long.
throw new Error(`Could not read the fare table ${quoted(name)}.`);
```

### On screen

- **Show the screen's own words, never `error.message`.** Word them as [Wording](../user-experience/wording.md#messages) says.

### In `scripts/`

- **When you write or change an error in `scripts/`, throw a plain `Error`, naming each value in quotes.** [When to define a class](#when-to-define-a-class) doesn't apply there. Wrong: a new `ManifestError` class in a script, which only its own tests tell apart.
- **Keep an error class `scripts/` already has, with a fixed `name`,** as [What a class carries](#what-a-class-carries) says.

## Changing this document

The reasons for these principles and the decisions behind them are in [error-handling.meta.md](error-handling.meta.md). Read it only when changing or questioning a rule here.
