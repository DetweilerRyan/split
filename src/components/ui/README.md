# UI primitives

Generic UI primitives, which may have one user, as [code layout](../../../docs/engineering/code-layout.md#where-a-module-goes) says: each shows none of the app's own data or words. Each module's readme says what it's for and how to use it, and its sidecar says why it's built as it is.

| Module                                                                       | Use it for                                                                                                          |
| :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| [`useDeferredUntilRest`](deferred-until-rest/useDeferredUntilRest.readme.md) | Which rows of a list to show now, holding back others' changes while the person touches or scrolls the page         |
| [`pageRest`](page-rest/pageRest.readme.md)                                   | Whether the page is at rest, with nobody touching or scrolling it and nothing covering it, so what's on it may move |
| [`Sheet`](Sheet.readme.md)                                                   | A modal bottom sheet that rises from the bottom edge and slides back down                                           |
| [`tapGuard`](tapGuard.readme.md)                                             | Letting a tap act only on a control that has stayed still long enough to be seen                                    |

Add a row when you add a primitive.
