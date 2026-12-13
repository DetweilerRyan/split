# Observability

What the app's logs, analytics and error trackers may hold, and how they name a person. How code decides what to do when something fails is in [Error handling](error-handling.md).

## Server logs

- **Never log a token or a secret key.**
- **Name a room by its ID in a log line,** until [Sensitive values](#sensitive-values) changes. A log line that names the room shows which room failed.
- **Leave an error no route handles to `onRequestError`, in [`instrumentation.ts`](../../instrumentation.ts).** It logs each one as one line, the same way each time. The line holds the error's name, message, stack and every `cause`, the request's path without its query, and the route.

```ts
// Wrong: the room is hashed, or left out, so nobody can tell which room failed.
console.error(`Could not save the seating plan of room ${sha256(roomId)}:`, error);
console.error('Could not save a seating plan:', error);

// Right: the room's ID, and the error with its causes.
console.error(`Could not save the seating plan of room "${roomId}":`, error);

// Wrong: a route catches what it can't handle, to log it in a format of its own.
catch (caught) {
  console.error(`[seating] ${String(caught)}`);
  return new Response('Something went wrong.', { status: 500 });
}
```

## Sending a value off the device

- **Ask the owner before adding analytics or an error tracker.** None is chosen yet, and each is a new dependency, as [Choosing and adding dependencies](dependencies.md) says. Wrong: adding an error tracker's package to see server errors.
- **Ask the owner before adding a way to tell people a bug affected them.** Wrong: showing a notice on each phone a bug affected, without asking.

## Naming a person

- **Name a person by their `SessionUserId`,** the random ID each phone keeps, never by their name. Wrong: a log line saying `Could not save the claim of "Priya"`.

## Sensitive values

Keeping room IDs and other sensitive values out of logs, data loss prevention, waits for beta, in [#384](https://github.com/DetweilerRyan/split/issues/384).

## Changing this document

The reasons for these rules and the decisions behind them are in [observability.meta.md](observability.meta.md). Read it only when changing or questioning a rule here.
