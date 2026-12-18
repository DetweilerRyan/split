# Components

UI that more than one route uses, as [code layout](../../docs/engineering/code-layout.md#the-layers) says, and generic UI primitives in [`ui/`](ui/README.md). Code layout says what belongs here, and `npm run lint` fails a module here, outside `ui/`, that fewer than two folders import.

| Folder                | Holds                                              |
| :-------------------- | :------------------------------------------------- |
| [`ui/`](ui/README.md) | Generic UI primitives, indexed in their own README |

No feature module is shared by two routes yet. Add a row when one is.
