# User-experience design principles

Nine principles for deciding what a person sees, hears and taps in SplitSmart. Each says how to decide, with the reason, so it applies to cases no rule names.

The principles are axioms. Each stands on its own, and this document links to no other but its sidecar. The topic documents apply them and link up to the principle each rule serves, never the reverse. When a topic document and a principle seem to disagree, follow the principle and fix the topic document.

Each principle is a strong default. When two pull apart, weigh them as [When two principles pull apart](#when-two-principles-pull-apart) says. Only the bullets under a principle's "Invariants" are absolute. A topic document says "never" only for an invariant, a hard technical fact, or a definition.

Design mobile first, in the existing interface's visual language. Use a clear hierarchy, compact layouts and touch-friendly controls, and keep important status easy to find on a small screen.

Apply the principles to what your task designs or changes. Don't redesign other screens to fit them unless the task asks. Not all existing screens follow them yet, so follow the principle, not the nearest screen.

| #   | Name                                                                                                              | Principle                                                                                           |
| :-- | :---------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| 1   | [Calm](#1-calm-mostly-the-persons-own-input-moves-the-layout)                                                     | Mostly the person's own input moves the layout; others' changes move it only as much as they matter |
| 2   | [Honest interface](#2-honest-interface-show-whats-true-and-offer-what-works)                                      | Show what's true, and offer what works                                                              |
| 3   | [Plain words](#3-plain-words-one-meaning-in-table-talk-for-eyes-ears-and-fingers)                                 | One meaning, in table talk, for eyes, ears and fingers                                              |
| 4   | [Just in time](#4-just-in-time-put-each-action-where-and-when-the-job-needs-it)                                   | Put each action where and when the job needs it                                                     |
| 5   | [Any phone, across the table](#5-any-phone-across-the-table-design-for-320px-in-any-grip-and-the-person-opposite) | Design for 320px in any grip, and for the person opposite                                           |
| 6   | [Earned features](#6-earned-features-add-only-what-a-current-job-needs)                                           | Add a screen, control or state only when a current job needs it                                     |
| 7   | [One shared table](#7-one-shared-table-everyone-sees-the-same-room)                                               | Everyone sees the same room, and your own taps never wait or get lost                               |
| 8   | [Accessibility](#8-accessibility-everything-works-by-any-sense-and-input)                                         | Everything works for everyone, by any sense and input                                               |
| 9   | [Continuity](#9-continuity-every-change-shows-where-it-came-from)                                                 | Every change shows where it came from                                                               |

Refer to a principle by its name.

## 1. Calm: mostly the person's own input moves the layout

Mostly the person's own input (a tap, keypress or gesture) moves the layout; others' changes move it only as much as they matter. Values others change routinely update in place, where they'll look. A screen that shifts under someone else's change makes a person lose their place, or tap the wrong thing.

A change others cause may move or displace things when moving is how it's made visible. Faces arriving in Share are the example. They confirm that people really joined, and show that the room is live. Later updates from others then don't surprise. Routine updates, such as a claim, a total or a name, change in place.

Decide by asking whether this person's own input caused the change. If not, ask whether how much it moves matches how much it matters.

Apply it by:

- **Keeping the layout still for routine changes others cause.**
- **Avoiding moving what the person is reading or about to tap,** and keeping their place still when it can't be helped.
- **Offering undo for a change that removes or overwrites something the person can't simply redo with the same control,** rather than asking to confirm.
- **Interrupting rarely, for what ends the room or can't be undone.**
- **Telling the person about the rest where they'll look,** without taking their focus.

**Invariants:**

- **Never move a control while it's being pressed, and act on release.** A press ends when its tap is cancelled.
- **Never let a tap activate a control the person couldn't yet have seen where it is.** A control still moving, or just appeared or moved under a finger on its way, can't have been seen there.
- **Never single anyone out in front of the table,** such as who hasn't paid. The split's own figures aren't singling out; calling out one person's lapse or choice is.
- **Never suggest, preselect or rank tips.**

## 2. Honest interface: show what's true, and offer what works

Show what's true, including the money, and offer what works or will work, saying when. A person acts on what the screen shows, so a state, cue or control that isn't true costs them a wrong move.

Decide by asking whether every visible state, cue and control would survive the person acting on it. The money is the main case, and its total is an invariant. The person can see it add up, with any rounding shown.

Apply it by:

- **Designing every state a person can reach,** such as empty, full, offline and an error, not only the one where everything works.
- **Leaving out a control that can't work,** and explaining one that will work later.
- **Showing only what this phone knows,** such as who is in the room, and saying when it may be out of date.

**Invariants:**

- **What everyone owes, plus what's unclaimed, adds up to the bill.**

## 3. Plain words: one meaning, in table talk, for eyes, ears and fingers

Give each thing one name, in the words friends at a table use, and the same name to sight, sound and touch. A person who meets two words for one thing, or hears different words than they see, has to stop and translate.

Decide by asking whether a friend at the table would say it, and whether a screen reader hears the visible words first.

Apply it by:

- **Using one term for each concept,** everywhere it appears.
- **Saying what happened, then what to do.**
- **Giving each control the name it shows,** so what a person hears matches what they see.

## 4. Just in time: put each action where and when the job needs it

Put each action where and when the job needs it, with one destination. A screen that offers everything at once buries the one thing the person came to do.

Decide by naming the job the action serves at that moment, in the person's situation. If none does now, put it behind one level of disclosure, such as a menu. Give every way into the same task the same destination, such as one dialog.

Apply it by:

- **Knowing the jobs before placing the actions.**
- **Letting a new action or control appear only on the person's own action, or when the screen loads.** Controls that come with what others add to the room fade in place instead.

## 5. Any phone, across the table: design for 320px in any grip and the person opposite

Design for a 320px phone held in any grip, in either hand, and for the person across the table. People pass a phone round, or hold it up to be scanned.

Decide by checking that the screen reflows at 320px and that its targets are big enough. Then ask whether a second person could read or scan it at arm's length.

Apply it by:

- **Fitting the narrowest phone without scrolling sideways.**
- **Making every target big enough for an imprecise thumb.**
- **Making what another person reads or scans large enough to read across the table.**

## 6. Earned features: add only what a current job needs

Add a screen, control or state only when a current job needs it, not one you expect. Each addition is something every person has to read past.

Decide by naming the current job an addition serves. An expected job doesn't count. Simple to use may take more work behind one screen.

Apply it by:

- **Naming the job an addition serves** before designing it.
- **Showing a rare state a person can reach** with the least that's still true.

## 7. One shared table: everyone sees the same room

Everyone sees the same room. Your own taps never wait and never get lost. The room is the table's shared record, so it has to agree on every phone.

Decide by asking whether two people acting at once, or one offline, end up seeing the same truth.

Apply it by:

- **Showing a person's own change at once,** with nothing to wait for.
- **Showing what the room records about who did what,** such as whose claim each one is.
- **Letting someone into the room only once they've said who they are.**

## 8. Accessibility: everything works by any sense and input

Everything works for everyone, by any sense and any input. A person who can't see colour, hear or tap precisely, or who is made ill by motion, splits the bill too.

Decide by asking whether it can be perceived, operated and understood without sight, colour, a precise touch or motion.

Apply it by:

- **Announcing a change of status without moving focus.**
- **Honouring the person's setting to reduce motion.**

**Invariants:**

- **Never carry meaning by colour alone, or by motion alone.**

## 9. Continuity: every change shows where it came from

After the screen loads, avoid things popping in or vanishing; show where they came from. A thing enters from where it comes from, leaves toward where it goes, and changes in place by fading. A change with no visible path makes a person rebuild the screen in their head.

Motion settles without a bounce. The one exception is a gesture with momentum, such as a flicked card, which may overshoot slightly, as a thrown object would.

Decide by asking where this was a moment ago, and whether the motion shows that path or only decorates.

Apply it by:

- **Opening a thing from what opened it, or from the edge it belongs to,** and closing it back the same way.
- **Changing a value in place by fading it,** rather than counting through numbers that aren't true.
- **Moving like a physical object that settles,** quickly and without a bounce, unless the person flicked it.
- **Letting a drag follow the finger,** and carry on at the speed it was let go.

**Invariants:**

- **Never hold up a drag, a swipe, a scroll or Escape while something moves.**

## When two principles pull apart

- **Honest interface wins over earned features for any state a person can reach.** Show it with the least that's true, and add no workaround.
- **Calm bounds just in time.** A timely action appears on the person's own action or on load, not by moving the screen under them.
- **Calm limits how honest interface speaks:** say what affects the person, quietly, where they'll look.
- **Calm decides whether others' changes move; continuity decides how anything changes.** Others' routine changes fade in place.
- **Accessibility bounds continuity:** with motion reduced, movement is instant and only short fades remain.
- **Honest interface and one shared table can outweigh calm, in proportion.** A change others cause may move things when that movement is how the person sees it's true, or that the room is live. The more it moves, the more it must matter.

## Changing this document

Where each principle comes from, its sources, and the decisions behind it are in [design-principles.meta.md](design-principles.meta.md). Read it only when changing or questioning a principle here.
