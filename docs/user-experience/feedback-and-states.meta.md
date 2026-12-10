# Feedback and states: reasons and sources

Why [Feedback and states](feedback-and-states.md)'s rules are as they are. Read this only when changing or questioning a rule there. Sentences marked **(opinion)** or **(house choice)** are judgments this repository made, not findings of a source.

The rules serve [_calm_](design-principles.md#1-calm-the-layout-moves-only-for-the-persons-own-tap), [_honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs), which the owner settled on 2026-12-10.

## Interrupting

- **Undo over confirm** follows Nielsen Norman Group on [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/), and W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/) on limiting interruptions.
- **Confirm what can't be undone, or deletes or ends something for the whole table,** generalises the confirm sheet the owner chose for deleting a receipt for everyone ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451), [#334](https://github.com/DetweilerRyan/split/issues/334)). The first draft said "affects everyone", which a review found too broad: almost any change to the room affects everyone. The narrower wording is the review's fix, made on 2026-12-10.
- **Undo in a snackbar at the bottom, over the page,** is Material's pattern, added with _continuity_ on 2026-12-10. Over the page, it moves nothing, as _calm_ asks.
- **No timer** is WCAG 2.2.1, [Timing Adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html): a person who reads or reaches slowly still gets to undo.
- **One at a time, announced as a status message,** keeps a screen-reader user hearing each one. **(opinion)**
- **Telling the rest where the person will look** is Calm Technology's periphery ([calmtech.com](https://calmtech.com)).

## States

- **Empty, full, offline and error** are the states the room has needed so far: full from [#338](https://github.com/DetweilerRyan/split/issues/338), offline from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575331066).
- **The least that's still true, with no workaround,** is the owner's "keep this simple" for a full room ([#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059)). It's how _honest interface_ wins over _earned features_ for a reachable state.
- **The offline state says when the rest will work,** as the offline message's "will sync when you reconnect" does. That's true because the phone keeps its changes, as [Sync and collaboration's sidecar](sync-and-collaboration.meta.md#what-was-checked) says.

- **The finished state** follows Atlassian's guidance on [empty states](https://atlassian.design/foundations/content/designing-messages/empty-state), applied to a receipt with nothing left to claim. The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session.

- **The money states,** unclaimed counting everything, unreadable amounts marked in every total, estimated until a bank charge, and others' changes shown in the breakdown, came with [Money](money.md) on 2026-12-10, from the owner's research request on money. Their gaps are [#349](https://github.com/DetweilerRyan/split/issues/349) and [#350](https://github.com/DetweilerRyan/split/issues/350), which the owner filed. **(house choice)**
- **Others' changes to your total fade in place and show in your breakdown, not a snackbar,** because a snackbar is for undoing your own change, and _calm_ keeps others' routine changes quiet.

## Pressing

- **A tint over the pressed control** is Material's state layer: the press shows at once, and the layout doesn't change, as _calm_ asks. Added with _continuity_ on 2026-12-10.
- **No elevation system,** unlike Material's. The interface's cards and dialogs need none so far. **(house choice)**

- **Touch-down to show, release to act, cancel on moving off or scrolling** is how platform buttons behave, so a person who starts a scroll on a button doesn't trigger it. **(opinion)**, from the session's knowledge of the platforms. The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session.
- **Press styles barely built** is the coordinating session's count: one `active:` style in the app on 2026-12-10. #346 was widened for it.

## Controls

- **No control for an unbuilt feature:** the owner held the menu's Delete item back until [#334](https://github.com/DetweilerRyan/split/issues/334) builds it ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451)).
- **A disabled control with its reason, for one that will work later,** is the research's limit on that rule. Hiding it would leave the person not knowing it exists. **(opinion)**
- **No "Try again" that can't work** comes from [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059) and [#341](https://github.com/DetweilerRyan/split/pull/341): a full room stays full until someone leaves, so retrying at once changes nothing.

## Known exceptions

- **Listing them is the owner's choice on 2026-12-10,** each with the issue that fixes it.
- **No undo for deleting an item or removing a person** is [#346](https://github.com/DetweilerRyan/split/issues/346)'s.
- **The claim chip's unexplained disabled state** goes with [#339](https://github.com/DetweilerRyan/split/issues/339): once a newcomer names themselves before entering, nobody in the room can lack a name.

## Sheets

- **One "Done" for changes applied at once, "Cancel" only where nothing has applied,** follows _honest interface_: a Cancel that can't undo what already synced would lie. The owner adopted all nine ideas from a survey of other design guidelines on 2026-12-10, in the coordinating session.
- **One closing path for swipe, tap outside and Escape** keeps one place to ask before losing typed text. **(house choice)**
- **One sheet at a time** keeps _continuity_'s path to each sheet readable. **(opinion)**
- **No swipe yet** is [#348](https://github.com/DetweilerRyan/split/issues/348).
