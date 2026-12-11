# Designing a UI: reasons

Why [designing-ui.md](designing-ui.md)'s steps are as they are. Read it only when changing or questioning a step there.

## The case

- **The steps are the path [#316](https://github.com/DetweilerRyan/split/issues/316) took,** as the owner asked on [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10. It went through job stories, a feature file the owner reviewed before any code, a [Claude Design canvas](https://claude.ai/artifact/VvA1GUTihnZ9YX8vbQXaJn) of options, decisions recorded on the issue, then Storybook stories the owner approved before the wiring.
- **That design found library words in the domain partway through.** The room's state used the sync libraries' words, and its offline cues keyed to a status a phone without signal never reaches. [naming.meta.md](../engineering/naming.meta.md#a-domain-states-name) has the details.

## Job stories

- **Job stories, not user stories.** User stories "describe functionality to be built, rather than motivations". A job story keeps the situation concrete and leaves the solution out ([Intercom, job stories](https://www.intercom.com/blog/accidentally-invented-job-stories); [Klement, using job stories](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/)).
- **A concrete situation, and no interface in "I want to":** the owner approved both with the phrasing conventions, in a session on 2026-12-10. They live here rather than in feature testing conventions, so the job-story form has one owner.

## Listing the states first

- **The owner called it the key step,** on the same issue: list the states a person can be in, as one union in their words, before drawing anything. By the time a component is named, the mock-ups have already fixed its states, and the engineering index's naming trigger fires too late.
- **Link, don't restate.** The naming rule, _honest types_ and _core and shell_ own the rules for the union. This document says only when to apply them, as [single source of truth](../prose/single-source-of-truth.md) asks.

## The other steps

- **Feature file and stories link to their owners,** feature testing conventions and Stories, which Delivery owns, rather than repeating them.
- **The phone widths Stories names:** The case started from a bar unreadable at 320px. The canvas uses the widths the stories open at, so a sketch and its story compare directly.
- **Two or three options, each with what it gives up:** the owner chose among options A and B on the case's canvas, and among artboards for the invite card.
- **Decisions on the issue, the session's calls beside them:** every one of the case's decisions was a dated issue comment, most listing "the session's calls, which the owner can overrule".
- **One story for each case of the union:** the `write-stories` skill starts from the same union, so the designed states and the stories come from one list, as the owner asked.
- **What would reopen it:** a second kind of discovery work, such as example mapping, which the owner's issue suggests splitting into its own document once there's more than a page of it.
