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

Code reads an error's fields, and whoever debugs it reads its message. Its message says what went wrong and what to do about it, as [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) asks.

This covers an error the code throws about particular values, in `app/`, `src/` and `scripts/`. A plain `Error` is fine when it's about no particular value, and nothing needs `instanceof`.

- **Keep the values an error is about as fields that are read-only at runtime:** a private field with a getter. Code then reads them without parsing the message.
- **Name each of those values in the message, in quotes.** An error tracker that groups errors by message then still groups them as one.
- **Write the message's next step for whoever debugs the error,** or none when its `cause` explains it.
- **Keep the error it caught as `cause`.**
- **Never show a person `error.message`.** [Wording](../user-experience/wording.md#messages) says what a screen shows instead.
- **A room ID in a message is a working link.** [Sync](sync.md#a-rooms-id) says when it may appear.

```ts
// Right: the invoice is a read-only field, quoted in the message, and the caught error is the cause.
export class InvoiceNotFoundError extends Error {
  override readonly name = 'InvoiceNotFoundError';
  readonly #invoiceId: InvoiceId;

  constructor(invoiceId: InvoiceId, options?: Readonly<ErrorOptions>) {
    super(`Could not find the invoice "${invoiceId}". Check that the ledger has synced.`, options);
    this.#invoiceId = invoiceId;
  }

  get invoiceId(): InvoiceId {
    return this.#invoiceId;
  }
}

// Wrong: the invoice is only in the message, so code must parse it.
throw new Error(`Could not find the invoice "${invoiceId}".`);

// Wrong: the invoice isn't quoted, so each one groups apart.
super(`Could not find invoice ${invoiceId}.`, options);

// Wrong: the caught error is lost.
catch (error) {
  throw new InvoiceNotFoundError(invoiceId);
}
```

## Changing this document

The reasons for these principles and the decisions behind them are in [error-handling.meta.md](error-handling.meta.md). Read it only when changing or questioning a rule here.
