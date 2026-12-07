# Naming

How to name code in this repository. Rules for other kinds of name will go here as they're decided.

Apply them to the code your task writes or changes. Some older code doesn't follow them yet, so follow the rule, not the nearest example.

## A dependency's type

A dependency's type is the type a function takes for something it calls, such as a client, so a test can pass a fake. [_Core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks code to take its effects this way. [_Earned complexity_](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) says when a use needs one.

- **Name the type for the role it plays for the code that takes it,** not for the service behind it. _Core and shell_ has that code declare the interface in its own terms.
- **Name a type with one method by the agent noun of its verb,** such as `RoomTokenIssuer` for `issue`.
- **Name a type with several methods by the job they do together,** such as `RoomProvisioner` for creating, writing and deleting a room.
- **Leave `Service`, `Manager` and `Store` out of the name.** The first two don't say what the work is. `Store` already means front-end state here, as in `ReceiptStore`.
- **Name the service in the function that builds the real implementation,** such as `liveblocksRoomTokenIssuer(env)`. Name a test's fake for the role, such as `fakeTokenIssuer`.
- **Name an error the caller checks for by what went wrong, not by the service,** such as `SecretKeyRefusedError`. [_Deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) counts an interface's errors as part of it.
- **Name a parameter that takes a function returning the dependency `open<Type>`,** such as `openTokenIssuer`. Name the value it returns for the type, such as `tokenIssuer`.

```ts
// Wrong: names the service, and reads as a collection of tokens.
export type LiveblocksTokens = { readonly issue: (roomId: RoomId) => Promise<string> };

// Right: the type names the role; the function that builds the real one names the service.
export type RoomTokenIssuer = { readonly issue: (roomId: RoomId) => Promise<string> };
export function liveblocksRoomTokenIssuer(env: ServerEnv): RoomTokenIssuer;
```

## Changing this document

The reasons for these rules and the decisions behind them are in [naming.meta.md](naming.meta.md). Read it only when changing or questioning a rule here.
