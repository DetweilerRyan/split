# Feedback and states: reasons and sources

Why [Feedback and states](feedback-and-states.md)'s rules are as they are. Read this only when changing or questioning a rule there. Each source is marked by kind: **(evidence)** for documentation or a study, **(anecdote)**, **(marketing)**, **(opinion)** or **(house choice)**, and **unverified** where the source wasn't read.

The rules serve [_calm_](design-principles.md#1-calm-mostly-the-persons-own-input-moves-the-layout), [_honest interface_](design-principles.md#2-honest-interface-show-whats-true-and-offer-what-works) and [_earned features_](design-principles.md#6-earned-features-add-only-what-a-current-job-needs), which the owner settled on 2026-12-10.

## Interrupting

- **Undo over confirm** follows Nielsen Norman Group on [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/), which offers undo alongside confirmation rather than in place of it: "do go to great lengths to provide undo, because some user errors will remain despite the even the best of confirmation dialogs". Making undo replace confirmation for most changes is a **(house choice)**. It also follows W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/) on limiting interruptions. **(evidence)**
- **Superseded wording: "confirm what can't be undone, or deletes or ends something for the whole table".** The next bullet replaced it. It generalised the confirm sheet the owner chose for deleting a receipt for everyone ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451), [#334](https://github.com/DetweilerRyan/split/issues/334)). The first draft said "affects everyone", which a review found too broad: almost any change to the room affects everyone. The narrower wording is the review's fix, made on 2026-12-10. **(house choice)**
- **Undo, not confirm, for deleting an item or removing a person,** and confirm only what ends the room or deletes what undo can't restore. The coordinating session's call in the first review of #353, on 2026-12-10, since undo can restore both. The confirm rule is now "rarely", with common cases. #346 adds the undo. **(house choice)**
- **"Offer undo, not a confirmation, for deleting an item or removing a person" was removed** in the seventh review of #353, on 2026-12-10. Undo-first and the confirm list already say it. **(house choice)**
- **"Tell the person where they'll look" no longer says "without moving focus",** since [Accessibility](accessibility.md#focus) owns where focus goes. Changed in the second review of #353, on 2026-12-10. **(house choice)**
- **"Open a dialog the person didn't ask for only to confirm a change"** replaced "Interrupt with a dialog only for a change that needs confirming" in the post-merge review of 2026-12-10. The old wording seemed to forbid dialogs a person opens themselves. **(house choice)** It is now "Avoid opening a dialog the person didn't ask for, except to confirm a change". **(house choice)**
- **The joining screen is a screen, not a dialog the person didn't ask for.** The coordinating session's call in the seventh review of #353, on 2026-12-10, so the dialog rule doesn't forbid it. **(house choice)**
- **Undo in a snackbar at the bottom, over the page, one at a time,** is Material's pattern. Material 1's [snackbars](https://m1.material.io/components/snackbars-toasts.html): "Snackbars provide brief feedback about an operation through a message at the bottom of the screen", and "Only one snackbar may be displayed at a time". **(evidence)** It was added with _continuity_ on 2026-12-10. Over the page, it moves nothing, as _calm_ asks. The rule's own "so nothing moves" moved here in the second review of #353, on 2026-12-10.
- **No timer** is WCAG 2.2.1, [Timing Adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html): a person who reads or reaches slowly still gets to undo. **(evidence)**
- **Only an undo snackbar waits; a status toast, such as "Table plan copied.", may time out.** A person who misses a status toast loses nothing, while a missed undo is lost for good. The coordinating session's call in the post-merge review of 2026-12-10. **(house choice)**
- **The room's toast was checked on 2026-12-10:** `useToast.ts` clears it after five seconds, and `Toast.tsx` shows one message at a time, at the bottom right over the page, in a status region. That fits a status toast. It has no undo, which is the known exception #346 fixes, so no new gap is listed. **(evidence)**
- **An undo snackbar stays until the person's next tap or keypress anywhere but Undo,** and avoids being replaced before then. The coordinating session's call in the second review of #353, on 2026-12-10. Material 1 also dismisses a snackbar on "user interaction elsewhere" **(evidence)**. The rest is a **(house choice)**.
- **How an undo meets other snackbars and toasts moved to [#346](https://github.com/DetweilerRyan/split/issues/346):** a new snackbar taking its place, a toast the person didn't cause waiting behind it, and a late result counting as not caused by them. After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)** The wording no longer implies that a second deletion replaces the first undo.
- **The status toast's example is made up,** "Table plan copied.", so no code change makes it stale. Changed in the fourth review of #353, on 2026-12-10. **(house choice)**
- **Moving focus doesn't count as the next action,** whether by Tab, Shift+Tab or a screen reader's navigation, so a person can reach Undo without losing it. The coordinating session's call in the third review of #353, on 2026-12-10. **(house choice)**
- **While a dialog is open, the snackbar shows at the bottom of the dialog's layer, above the dialog,** so a dialog never hides an undo. The coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Disagreement: Material times its snackbars out.** Material 1's snackbars "automatically disappear after a timeout or user interaction elsewhere" **(evidence)**. Material also keeps essential actions out of snackbars, from the session's knowledge of Material 3, not a page read. Here the undo is the only way back from a change made without a confirmation, so it doesn't time out. **(house choice)**
- **Undo's keyboard and screen-reader access is [Accessibility](accessibility.md#focus)'s rule,** so this document links to it. **(house choice)**
- **One at a time, announced as a status message,** keeps a screen-reader user hearing each one. **(opinion)**
- **Telling the rest where the person will look** is Calm Technology's periphery ([calmtech.com](https://calmtech.com)). **(opinion)**, as a design manifesto, not a study.
- **Undo is offered for a change that removes or overwrites something,** the coordinating session's call in the eighth review of #353, on 2026-12-10. A change that adds something needs no undo to be safe. **(house choice)**
- **Confirming is "rarely", with the common cases listed,** and a dialog the person didn't ask for is "avoid". The joining and room-full screens are screens, not interruptions. Softened in the eleventh review of #353, on 2026-12-10, from the owner's decision that only invariants are absolute, as [the principles' sidecar](design-principles.meta.md#defaults-and-invariants) says. **(house choice)**
- **The undo-first rule and "tell the person where they'll look" were removed,** since they repeated _calm_'s bullets. Removed in the eleventh review of #353, on 2026-12-10. **(house choice)**

## States

- **Empty, full, offline and error** are the states the room has needed so far: full from [#338](https://github.com/DetweilerRyan/split/issues/338), offline from [#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575331066). **(house choice)**
- **The least that's still true, with no workaround,** is the owner's "keep this simple" for a full room ([#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059)). It's how _honest interface_ wins over _earned features_ for a reachable state. **(house choice)**
- **The offline state says when the rest will work,** as the offline message's "will sync when you reconnect" does. That's true because the phone keeps its changes, as [Sync and collaboration's sidecar](sync-and-collaboration.meta.md#what-was-checked) says. **(house choice)**

- **The finished state** follows Atlassian's guidance on [empty states](https://atlassian.design/foundations/content/designing-messages/empty-state), applied to a receipt with nothing left to claim. **(evidence)**

- **The money states moved to [Money](money.meta.md#states)** in the post-merge review of 2026-12-10, since they're about money, and this document links there. **(house choice)**
- **"What changed", not "who changed",** such as "Pizza now split with Sam". The room records only whose claim each one is, not who tapped ([#345](https://github.com/DetweilerRyan/split/pull/345)'s decision A), and keeps no history, so this phone works out the change itself. The coordinating session's call in the first review of #353, on 2026-12-10, recorded on [#350](https://github.com/DetweilerRyan/split/issues/350). **(house choice)**
- **The "what changed" line's lifetime moved to [#350](https://github.com/DetweilerRyan/split/issues/350),** and "All claimed" beside the reconciliation line, shown only when nothing is unclaimed, moved to [#349](https://github.com/DetweilerRyan/split/issues/349). After the fifth review of #353, the owner moved feature-level edge cases into the issues they serve. **(house choice)** The documents keep "show what changed in the person's breakdown, not in a snackbar" and "design the finished state".
- **The breakdown's form, and how a person learns their total changed,** are left to #350's design, so they're in the known exception, not a rule. The coordinating session's call in the second review of #353, on 2026-12-10. **(house choice)**
- **Others' changes to your total show in your breakdown, not a snackbar,** because a snackbar is for undoing your own change, and _calm_ keeps others' routine changes quiet. The fade is [Layout and motion](layout-and-motion.md#animation)'s, so the post-merge review left only a link here. Its gap is [#350](https://github.com/DetweilerRyan/split/issues/350). **(house choice)**
- **"Show a state a person can reach, however rare" was removed** in the eighth review of #353, on 2026-12-10. It copied _earned features_' bullet, and the precedence between principles already says "no workaround". **(house choice)**
- **The offline example is made up,** "You can keep claiming. It'll sync when you're back online.", so it doesn't copy the app. Changed in the eleventh review of #353, on 2026-12-10. **(house choice)**

## Pressing

- **The tint fades in on touch-down with the fast effects spring,** like any other colour change. The coordinating session's call in the sixth review of #353, on 2026-12-10. The two press rules became one, "Start showing every press on touch-down", in the seventh review of #353, on 2026-12-10. **(house choice)**
- **A tint over the pressed control** is Material's state layer: the press shows at once, and the layout doesn't change, as _calm_ asks. Added with _continuity_ on 2026-12-10. **(opinion)**, from the session's knowledge of Material; no page on state layers was read.
- **Touch-down to show, release to act, cancel on moving off or scrolling** is how platform buttons behave, so a person who starts a scroll on a button doesn't trigger it. **(opinion)**, from the session's knowledge of the platforms. WCAG 2.5.2, [Pointer Cancellation](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html), supports it. It asks that "the down-event of the pointer is not used to execute any part of the function", or that it can be aborted. **(evidence)**
- **Press styles barely built** is the coordinating session's count: one `active:` style in the app on 2026-12-10. #346 was widened for it. **(evidence)**

## Controls

- **No control for an unbuilt feature:** the owner held the menu's Delete item back until [#334](https://github.com/DetweilerRyan/split/issues/334) builds it ([#316](https://github.com/DetweilerRyan/split/issues/316#issuecomment-7575867451)). **(house choice)**
- **A disabled control with its reason, for one that will work later,** is the research's limit on that rule. Hiding it would leave the person not knowing it exists. **(opinion)**
- **No "Try again" that can't work** comes from [#338](https://github.com/DetweilerRyan/split/issues/338#issuecomment-7593707059) and [#341](https://github.com/DetweilerRyan/split/pull/341): a full room stays full until someone leaves, so retrying at once changes nothing. **(house choice)**
- **"Leave it out when retrying now can't change the result"** replaced "only something outside the phone" in the thirteenth review of #353, on 2026-12-10. The example is made up. **(house choice)**

## Known exceptions

- **Listing them is the owner's choice on 2026-12-10,** each with the issue that fixes it. **(house choice)**
- **No undo for deleting an item or removing a person** is [#346](https://github.com/DetweilerRyan/split/issues/346)'s. **(house choice)**
- **The item's claim button's unexplained disabled state** (`aria-disabled` in `ItemRow.tsx`) happens only while the room has no people, since `useActiveIdentity.ts` falls back to the first person. The fourth review of #353, on 2026-12-10 corrected the exception, which said it lasted until the person chose a name. It goes with [#339](https://github.com/DetweilerRyan/split/issues/339): once a newcomer names themselves before entering, nobody in the room can lack a name. **(evidence)**

## Sheets

- **Every sheet has a visible close,** so it never depends on a swipe or Escape. The coordinating session's call in the sixth review of #353, on 2026-12-10. **(house choice)**
- **A sheet or dialog that applies only on Save shows "Save" and "Cancel",** as a third case beside "Done" and a close button. The coordinating session's call in the seventh review of #353, on 2026-12-10. Before Save, nothing has applied, so Cancel tells the truth. **(house choice)**
- **Discarding typed text that would take long to enter again is a change to confirm,** added to the allowed confirmations in the sixth review of #353, on 2026-12-10, so the rule agrees with asking before losing typed text. **(house choice)**
- **One "Done" for changes applied at once, "Cancel" only where nothing has applied,** follows _honest interface_: a Cancel that can't undo what already synced would lie. **(house choice)**
- **One closing path for swipe, tap outside and Escape** keeps one place to ask before losing typed text. **(house choice)**
- **Confirming before discarding typed text is stated once, in Interrupting's confirm rule.** The closing path's rule points to it, from the seventh review of #353, on 2026-12-10. [React](../engineering/react.md#layout)'s `discardWarning` says how it's built and links here. It was placed in this document in the fifth review of #353, on 2026-12-10, since the rule is about what a person meets. **(house choice)**
- **Disagreement: Apple's [sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) guidance pairs Done with Cancel.** Here "Cancel" shows only where nothing has applied yet, since a change that already synced can't be cancelled. **(evidence)**, unverified: the page renders only with JavaScript, so it wasn't read on 2026-12-10.
- **Apple's sheets guidance supports one sheet at a time, and swiping to dismiss with a confirmation when there are unsaved changes.** **(evidence)**, unverified on the same grounds.
- **One sheet at a time** keeps _continuity_'s path to each sheet readable. **(opinion)**
- **No swipe yet** is [#348](https://github.com/DetweilerRyan/split/issues/348). **(house choice)**
