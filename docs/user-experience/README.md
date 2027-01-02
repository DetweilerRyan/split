# User experience

What a person sees, hears and taps in SplitSmart, and how it behaves: the design principles, and the rules for each topic. Each document is listed below with when to read it.

[`AGENTS.md`](../../AGENTS.md) points here rather than to each document. Read this index, then each document whose "Read when" matches.

Read [Design principles](design-principles.md) before any change to what a person sees, hears or taps, whichever rows match. It has no row, since every such change would match one.

How a design is made, from job stories to approved stories, is [Discovery](../discovery/README.md). How code is written, including names in code, is [Engineering](../engineering/README.md).

## Index

| Document                                            | Read when                                                                                                                                                                                                                                                                                                                                                         |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Layout and motion](layout-and-motion.md)           | Before adding or changing anything that moves, appears, disappears or changes size on a screen, or when it does; an animation, transition or gesture; a layer that covers controls or appears unasked, such as a sheet or a toast; a control or text that must fit a narrow phone; or something shown for another person to read or scan, such as a code          |
| [Accessibility](accessibility.md)                   | Before adding or changing a control, its accessible name, a status message, colour that carries meaning, a target's size, vibration, or motion that carries meaning; or before adding or removing a screen, a dialog, a sheet or a control, drawing a list others can remove rows from, or handling a key, each of which decides where focus goes                 |
| [Wording](wording.md)                               | Before writing or changing any words on screen: a label, heading, message or accessible name                                                                                                                                                                                                                                                                      |
| [Feedback and states](feedback-and-states.md)       | Before adding a dialog, sheet, confirmation, undo, snackbar or toast; adding an action that removes or overwrites something; adding a screen, a panel or a field, which owes its empty, full, finished, opening, reconnecting, offline and error states; or changing what a breakdown says changed, how a press shows, or whether a control is hidden or disabled |
| [Money](money.md)                                   | Before changing how an amount is worked out, split, rounded, converted, reconciled or explained, in the domain's code or on screen, or how a tip is entered or an amount is shown                                                                                                                                                                                 |
| [Sync and collaboration](sync-and-collaboration.md) | Before adding or changing how a person's own change, another person's change, two changes that clash, who's in the room, or anything that waits on storage or the network shows on screen, in a component or in the server's code that answers it; or how a newcomer joins the room                                                                               |

## Adding a document

Follow [Adding a procedure](../engineering/README.md#adding-a-procedure) in the engineering index, with two differences:

- **Write the document as `docs/user-experience/<topic>.md`,** with its row in the index above.
- **Start each rules section with a line linking up to the principle it serves** in [Design principles](design-principles.md). Never link a principle down to the document. A section may also link the principle whose invariant it applies.

## Where the app falls short

Where the app doesn't yet follow these rules is tracked in [issues labelled `user-experience`](https://github.com/DetweilerRyan/split/issues?q=is%3Aissue+is%3Aopen+label%3Auser-experience).

## Changing this document

The reasons for this folder and its layout are in [README.meta.md](README.meta.md). Read it only when changing or questioning it.
