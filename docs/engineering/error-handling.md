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
- **When only a request can tell, answer it with an error,** and log what's wrong. Follow [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour): an error says what went wrong and what to do about it.
- **Let a failure reach someone who can fix it.** Never catch an error only to carry on: log it, answer with it, show it, or throw it on.
- **Give a setting a default only when the app works fully without it,** such as a page size.

## Changing this document

The reasons for these principles and the decisions behind them are in [error-handling.meta.md](error-handling.meta.md). Read it only when changing or questioning a rule here.
