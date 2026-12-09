// The system clipboard. This is the only module that names `navigator.clipboard`, as
// docs/engineering/components.md asks of a browser API. The room's composition root passes what it
// gives to `RoomView`, whose tests pass a fake.

/** The system clipboard, or `undefined` outside a secure context, where the browser has none. */
export function systemClipboard(): Clipboard | undefined {
  return navigator.clipboard;
}
