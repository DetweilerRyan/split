# UI primitives

Generic UI primitives, which may have one user, as [code layout](../../../docs/engineering/code-layout.md#where-a-module-goes) says: each shows none of the app's own data or words. Each module's readme says what it's for and how to use it, and its sidecar says why it's built as it is.

| Module                                   | Use it for                                                                                                                                         |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`AnimatedList`](AnimatedList.readme.md) | A list whose rows fade and slide as others change it, but never under the person's finger, and `pageRest`, which tells it when the page is at rest |
| [`Sheet`](Sheet.readme.md)               | A modal bottom sheet that rises from the bottom edge and slides back down                                                                          |
| [`tapGuard`](tapGuard.readme.md)         | Letting a tap act only on a control that has stayed still long enough to be seen                                                                   |

Add a row when you add a primitive.
