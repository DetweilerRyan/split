# User experience

What a person sees, hears and taps in SplitSmart, and how it behaves: the design principles, and the rules for each topic. Each document is listed below with when to read it.

[`AGENTS.md`](../../AGENTS.md) points here rather than to each document. Read this index, then each document whose "Read when" matches.

How a design is made, from job stories to approved stories, is [Discovery](../discovery/README.md). How code is written, including names in code, is [Engineering](../engineering/README.md).

## Index

| Document                                            | Read when                                                                                                                                                                                                                                                                  |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Design principles](design-principles.md)           | Before designing, changing or reviewing anything a person sees, hears or taps                                                                                                                                                                                              |
| [Layout and motion](layout-and-motion.md)           | Before changing what moves on a screen, or when; adding an animation, transition or gesture; fitting a screen to a narrow phone; or showing something another person reads or scans                                                                                        |
| [Accessibility](accessibility.md)                   | Before adding or changing a control, its accessible name, a status message, colour that carries meaning, a target's size, where focus goes, vibration, or motion that carries meaning                                                                                      |
| [Wording](wording.md)                               | Before writing or changing any words on screen: a label, heading, message or accessible name                                                                                                                                                                               |
| [Feedback and states](feedback-and-states.md)       | Before adding a dialog, sheet, confirmation, undo, snackbar or toast; designing an empty, full, finished, opening, reconnecting, offline or error state, or what a breakdown says changed; changing how a press shows; or deciding whether a control is hidden or disabled |
| [Money](money.md)                                   | Before changing how an amount is worked out, split, rounded, converted, reconciled or explained on screen, or how a tip is entered or an amount is shown                                                                                                                   |
| [Sync and collaboration](sync-and-collaboration.md) | Before designing how a person's change, another person's change, presence, or anything that waits on storage or the network shows on screen, or how a newcomer joins the room                                                                                              |

## Adding a document

Follow [Adding a procedure](../engineering/README.md#adding-a-procedure) in the engineering index, with two differences:

- **Write the document as `docs/user-experience/<topic>.md`,** with its row in the index above.
- **Start each rules section with a line linking up to the principle it serves** in [Design principles](design-principles.md). Never link a principle down to the document. A section may also link the principle whose invariant it applies.

## Where the app falls short

Where the app doesn't yet follow these rules is tracked in [issues labelled `user-experience`](https://github.com/DetweilerRyan/split/issues?q=is%3Aissue+is%3Aopen+label%3Auser-experience).

## Changing this document

The reasons for this folder and its layout are in [README.meta.md](README.meta.md). Read it only when changing or questioning it.
