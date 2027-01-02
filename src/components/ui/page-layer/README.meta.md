# `pageLayer`: reasons and sources

Why [`pageLayer`](README.md) is built as it is. Read this only when changing or questioning it.

- **A marker says what the layer is, not what any reader does with it.** Each reader acts on it in its own way: a cover that lets taps through holds no control for the tap guard, but still keeps the page from rest.
  - **Option not taken: a marker for each reader.** A sheet would state one fact twice, and could forget one.
  - **Option not taken: each layer telling its readers it's up.** Every layer would need each reader's context, and one that forgot would let rows move under it.
- **A data attribute, not a hook or a component.** It needs no code in the layer, and a reader finds it from the page alone.
