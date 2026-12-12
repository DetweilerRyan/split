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

## What an error holds

An error is read by code, by a log and, through its message, by whoever debugs it. What its message says follows [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour): what went wrong and what to do about it.

- **Keep the values an error is about as readonly fields,** so code can read them without parsing the message.
- **Name each of those values in the message, in quotes,** so an error tracker that groups errors by message still groups them as one.
- **Keep the error it caught as `cause`.**
- **Show a person the screen's own words, never `error.message`,** worded as [Wording](../user-experience/wording.md#messages) says.
- **Treat a room ID as sensitive in any log or error tracker.** A room ID is a working link: whoever has it can open the room.

```ts
// Right: the invoice is a field, quoted in the message, and the caught error is the cause.
export class InvoiceNotFoundError extends Error {
  override readonly name = 'InvoiceNotFoundError';
  readonly invoiceId: InvoiceId;

  constructor(invoiceId: InvoiceId, options?: Readonly<ErrorOptions>) {
    super(`Could not find the invoice "${invoiceId}". Check the link and try again.`, options);
    this.invoiceId = invoiceId;
  }
}

// Wrong: the invoice is only in the message, unquoted, and the caught error is lost.
throw new Error(`Could not find invoice ${invoiceId}`);
```

## Changing this document

The reasons for these principles and the decisions behind them are in [error-handling.meta.md](error-handling.meta.md). Read it only when changing or questioning a rule here.
