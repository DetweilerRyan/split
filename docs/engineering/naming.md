# Naming

How to name code in this repository, and how to name a service the app depends on, wherever it's written of. Rules for other kinds of name will go here as they're decided.

Apply them to the code your task writes or changes. Follow the rule, not the nearest example.

## A dependency's type

A dependency's type is the type a function takes for something it calls, such as a client, so a test can pass a fake. [_Core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks code below a composition root to take each dependency this way. [When two principles pull apart](code-design-principles.md#when-two-principles-pull-apart) says which of these earned complexity counts.

- **Name the type for the role it plays for the code that takes it,** not for the service behind it. _Core and shell_ has that code declare the interface in its own terms.
- **Name the type of a `deps` or `config` object `<Name>Deps` or `<Name>Config`,** after the component or function that declares it, such as `SeatPickerDeps`, or named for what the module is about, when two of its functions share it.
- **Name a type with one method by the agent noun of its verb,** such as `InvoiceSender` for `send`.
- **Name a type with several methods by the job they do together,** such as `BackupArchiver` for saving, listing and restoring backups.
- **Leave `Service`, `Manager` and `Store` out of the name.** The first two don't say what the work is. `Store` already means front-end state here.
- **Name the service in the function that builds the real implementation,** such as `sendGridInvoiceSender(apiKey)`. Name a test's fake for the role, such as `fakeInvoiceSender`.
- **Name an error the caller checks for by what went wrong, not by the service,** such as `MailboxFullError`. [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) counts an interface's errors as part of it.

```ts
// Wrong: names the service, and reads as a collection of invoices.
export type SendGridInvoices = { readonly send: (invoiceId: string) => Promise<void> };

// Right: the type names the role; the function that builds the real one names the service.
export type InvoiceSender = { readonly send: (invoiceId: string) => Promise<void> };
export function sendGridInvoiceSender(apiKey: string): InvoiceSender;
```

## A domain state's name

A state the domain describes, such as who's in the room with you, is named for the person living through it. [_Core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) names the domain "in the domain's own words".

- **Name the domain's states in the words a person would use for them, not a library's,** such as `online` and `offline` rather than a sync library's `connected` and `disconnected`. [Wording](../user-experience/wording.md#terms) lists those words. [_Honest types_](code-design-principles.md#6-honest-types-let-the-types-rule-out-states-that-cant-happen) writes the states as a union's cases, so the cases are where those names live.
- **Keep a library's own terms in the adapter that translates them,** under `src/sync/`, `src/services/`, `app/api/_<name>/` or `convex/`: its status strings, and words such as awareness, presence, peer and client id. Only the adapter says how the library's states map onto the domain's. [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) has a module hide what its callers needn't carry, and the library's states are that.
- **Name the adapter's own types for the library,** such as `AblyConnectionState`, so a reader can tell which side of the translation a name is on.
- **Use the person's words in the domain's comments too,** such as "another phone" rather than "a peer".
- **`npm run lint` reports a sync library's word in a name or a union's case under `src/domain/`,** through [`naming/no-library-words`](../../scripts/lint/naming.readme.md). Rename it in the person's words. The rule doesn't read comments.

```ts
// Wrong: the domain repeats a library's states, so its callers learn the library's rules.
type BookingSheet = {
  readonly connection: { readonly status: 'connected' | 'disconnected' };
};

// Right: the domain says what a person sees; the adapter maps the library's states onto it.
type WhoIsBooking =
  | { readonly status: 'online'; readonly booking: readonly Guest[] }
  | { readonly status: 'offline'; readonly wereBooking: readonly Guest[] };
```

## A service's name

A service the app depends on is named for what it does for the app. This covers everything written, not only code: a document, a comment, a script, a test project, a message and an identifier.

- **Outside a service's own machinery, name what it does for the app, not the product.**
- **Convex is the data service:** it keeps the app's data, and sends each change to every phone as it happens. Use the term whole.
- **Its own machinery may name the product:** its folder, such as `convex/`; its settings, such as a config file, an environment variable, a deploy key or a firewall host; the adapter and the composition root that call it; and [its procedure](convex.md).
- **Use a narrower phrase where one says more,** such as "the server's copy of a room" or "who's in the room".
- **Don't name a product somewhere because another product is named there.** Reword that sentence to the outcome when you change it.

- Wrong: `npm run convex`, a Vitest project named `convex`, and the message "Convex's backend is ready."
- Right: `npm run data-service`, a project named `data-service`, and "The data service is ready."
- Wrong: "the backend", which takes in the app's own server, and `roomServerUrl` or "the room server", which name one thing the service keeps.
- Right: "the data service", and `dataServiceUrl`.

## Changing this document

The reasons for these rules and the decisions behind them are in [naming.meta.md](naming.meta.md). Read it only when changing or questioning a rule here.
