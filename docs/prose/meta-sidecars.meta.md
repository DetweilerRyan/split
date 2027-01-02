# Meta sidecars: reasons

The reasons for [Meta sidecars](meta-sidecars.md)'s rules.

## What a sidecar is for

- **A sidecar serves whoever changes the file next, and holds only reasons.** Without the reason, [Nygard wrote in 2011](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions), a newcomer to a decision can only "blindly accept" it or "blindly change it".
  - **A coding agent is that newcomer on every session.**
    - [A July 2026 study of 54,791 agent review comments](https://arxiv.org/abs/2607.21997) sorted 470 unresolved discussions. "Intentional design decisions" was one of the two commonest reasons a comment stayed unresolved.
    - [An October 2026 study of what agents follow](https://arxiv.org/abs/2610.38244) found written rules worked in 59 of 60 trials, and code examples alone in 38. It asks for keeping "the rationale and priorities that should guide future changes".
  - **Options not taken are part of the reason.** [PEP 1](https://peps.python.org/pep-0001/), read on 2026-12-22, has a "Rejected Ideas" section so that nobody ends up "bringing up the same rejected idea again".

## What to leave out

- **No history.** A sidecar that keeps what was true before grows with every change, and its old text misleads.
  - **Stale text beats the code.** In [320 runs of two coding agents](https://arxiv.org/abs/2610.30571) in October 2026, 90.1% of choices followed an out-of-date instruction file. One agent "pointed out the conflict in 79 of 80 runs and still followed the file".
  - **Size costs.** [A February 2026 study of context files](https://arxiv.org/abs/2602.11988) found that providing them "does not generally improve task success rates, while increasing inference cost by over 20% on average".
  - **Their size:** on 2026-12-22 the repository's 76 sidecars held 190,839 words, and the longest 21,463.
  - **Option not taken: a log that's never edited,** as architecture decision records keep. [Fowler, in March 2026](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html): an accepted record "should never be reopened or changed - instead it should be superseded".
    - That suits what those records are for: few decisions, high up, which seldom change. [A 2023 InfoQ article](https://www.infoq.com/articles/architectural-decision-record-purpose) says one that "turns into the 'Any Decision Record' has lost its purpose".
    - A file's decisions are many, and change with it. [matklad's 2021 `ARCHITECTURE.md`](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html) keeps to "things that are unlikely to frequently change", and sends a module's detail to "inline documentation".
  - **Cost:** a sidecar doesn't show how a rule came about. Git and the pull request do.
  - **Reopen when:** a sidecar's reader needs how a rule came about, and git and the pull request don't show it.
- **No record of who decided.** The reason and the options are what stop a decision being argued again. Nygard's format has no author and no date, and [MADR](https://adr.github.io/madr), read on 2026-12-22, makes both optional.
  - **Option not taken: a short mark that the owner chose it.** It would warn a later session off undoing a choice. The reason does that, and a mark on every entry is bulk.
  - **Option not taken: the owner's words, where the wording is the rule.** The rule's own text carries the wording.
- **No instructions.** A reader following a document must never need its sidecar, so anything to follow belongs in the document. [Zimmermann, in 2023](https://ozimmer.ch/practices/2023/04/03/ADRCreation.html), names the same fault in a decision record: a "Blueprint or Policy in Disguise".
- **No account of how the file works.** It's a second copy of what the file holds, and drifts each time the file changes.
  - **The decision's own statement is the exception.** An entry has to name what it explains, and it's rewritten or deleted when that changes.

## When a decision gets an entry

- **An entry is written before the work is called done,** because the reason is known then and lost soon after.
- **Only a decision someone could undo or argue again gets one,** or every choice would.

## What an entry holds

- **The parts are a decision record's, without its log.** Nygard's are context, decision and consequences. MADR adds the options considered, and one line: "Chosen option: …, because …".
  - **Costs are a part** because an entry with only benefits doesn't settle an argument. Nygard: "All consequences should be listed here, not just the 'positive' ones."
  - **Only options someone really weighed.** Zimmermann calls a made-up one a "Dummy Alternative": it's there to make the chosen option look better.
  - **Short.** Nygard asks for one or two pages for a whole record. Zimmermann: "hyperlinks or bibliographic references can be provided instead" of background.
- **A preference is said to be one.** With who decided left out, a choice of taste has no reason to give, and a made-up one would be argued with.

## Evidence

- **A sidecar describes what the code did only as a dated claim.** A claim that says when it was true stays true when the code changes. An undated one reads as today's state, and drifts.
  - **Only as evidence,** since a dated account of the code that supports no reason is history.
- **A sidecar links issues and pull requests as evidence.** It's read to question a rule, when the trail is the point. A rules document is followed, not audited, so a link there is only something to drift.

## Keeping it current

- **An entry is rewritten, not superseded,** for the reasons under [No history](#what-to-leave-out).
  - **The old choice stays as an option not taken** only when someone might try it again. That is the one thing its history is still good for.
- **An entry is brought to these rules when it's edited,** not all at once. On 2026-12-22 that would have meant rewriting 76 sidecars in one change.
  - **Cost:** older entries keep their history until someone edits them, and a new entry beside them may copy their form. The rule to write a new entry to the document is there for that.

## Naming and linking

- **`AGENTS.md` links its own sidecar, and no other file's.** Its rules have reasons as any document's do, and a sidecar nothing links is one nobody changing the file finds.
  - **Option not taken: its reasons in the sidecar of a guide that points to the rule.** Someone changing `AGENTS.md` would look beside it, and find nothing.
  - **Cost:** the link is two lines in what every session loads.

## Trusting the file over its sidecar

- **[`AGENTS.md`](../../AGENTS.md) says to trust the file where the two disagree on what it does.** A sidecar is right only about why. The October 2026 study above found one sentence giving the code precedence raised code-following from 4.2% to 91.4%.
  - **It's in `AGENTS.md`,** since a session reading a sidecar to question a rule hasn't read this document.

## A document of its own

- **These rules are one document, with a read trigger of their own.** On 2026-12-22 they were a section of [Single source of truth](single-source-of-truth.md), a 1,670-word document read before writing any documentation. A session read it once, then wrote entries hours later from habit.
  - **Option not taken: moving a module's usage document here too.** Its rules are about instructions, not reasons.
