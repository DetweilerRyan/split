# Code design principles: reasons and sources

Where the [code design principles](code-design-principles.md) come from, why they're written the way they are, and the decisions behind their rules. Read this only when changing or questioning a principle. Following them needs nothing from this file.

## The document

- **Asked for on [#110](https://github.com/DetweilerRyan/split/issues/110),** after research in a session on 2026-11-24 into six ideas the code already followed. The owner's choices are [recorded there](https://github.com/DetweilerRyan/split/issues/110#issuecomment-7140900477):
  - **"a code design principles doc that has a read trigger when an agent is reading or writing code. the readmes should largely be treated as overview and as an index with read triggers for each file in it's index".** So the engineering index's "Code style" section, from #83, moved here, and so did this sidecar, which was the index's.
  - **"make all four instructions",** after the six ideas were merged into four, so "that all of the material aspects of each principle be included in the new documentation but i don't want ambiguity to arrise from redundency".
- **Consolidated on [#115](https://github.com/DetweilerRyan/split/pull/115), on 2026-11-24,** at the owner's request to "simplify and consolidate any mentions of these new principles from other docs into the new one". Each general statement now lives here, and the other documents keep their specific rules with a link:
  - **The lookup-table rule** moved from [CRAP testing practices](testing/crap-testing-practices.md)'s responding steps to _least power_, with its line that a table of plain values is data. CRAP testing practices keeps the CRAP-specific half: oxCrap counts the move, so it doesn't pass.
  - **[Testing conventions](testing/testing-conventions.md#replacing-external-dependencies)' rule for passing a dependency in** links to _core and shell_, which asks it of code that decides with no cost clause. Its example, on 2026-11-24 `useActiveIdentity` taking only the provider's `setIdentity`, became _core and shell_'s "holding only what the code uses". Its "where it costs little" stayed there, for other new code that neither decides nor is a hook, since code layout makes hooks take their effects unconditionally. The consolidation first deleted it, which would have dropped that rule without the owner deciding to. It stayed until 2026-12-11, when the owner's [strict decision](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7629558075) on #372 replaced it: code below a root takes every store, service and effect from the root.
  - **The hook rule, then in [code layout](code-layout.md) and in [React](react.md#hooks) since #286,** links to _core and shell_, and says its own rule, from #93, is stricter: a hook takes its effects as arguments even when it only wraps the provider.
- **Not the `code-conventions.md` that #43 turned down** ([types and schemas' sidecar](types-and-schemas.meta.md)). That would have gathered rules; this holds only principles, and each rule stays in the document that owns it, which a principle links to.

## Where each principle comes from

Six ideas, merged into four where they said the same thing, so each has one home, and two more added after a second round of research.

| Principle                                             | From                                                                                                                                   |
| :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Essential logic apart from the machinery around it | Functional core, imperative shell; domain-driven design's isolated domain; Out of the Tar Pit's separation of essential and accidental |
| 2. State minimal, immutable and contained             | "Stateless first"; Out of the Tar Pit on state                                                                                         |
| 3. The least powerful construct                       | The rule of least power                                                                                                                |
| 4. Complexity only when a use needs it                | Progressive complexity; essentialism; the owner's "avoid hasty abstractions"; Matt Pocock on seams                                     |
| 5. A small interface over a lot of behaviour          | John Ousterhout's deep modules, as Matt Pocock applies them to agents                                                                  |
| 6. Types that rule out impossible states              | "Make illegal states unrepresentable"; "parse, don't validate"                                                                         |

- **Functional core, imperative shell:** Gary Bernhardt's [screencast](https://www.destroyallsoftware.com/screencasts/catalog/functional-core-imperative-shell) and his 2012 "Boundaries" talk, and notes on Scott Wlaschin's 2024 talk ["Moving IO to the edges of your app"](https://l-lin.github.io/architecture/functional-core-imperative-shell). The screencast says the design "often naturally allows isolated testing with no test doubles", with "an imperative shell with few conditionals, making reasoning about the program's state over time much easier".
- **Domain-driven design:** Eric Evans, [_Domain-Driven Design_](https://www.informit.com/store/domain-driven-design-tackling-complexity-in-the-heart-of-software-9780321125217) (2003), chapter 4, "Isolating the Domain". [Smart UI](https://dev.to/ielgohary/layered-architecture-and-smart-ui-domain-driven-design-by-eric-evans-part-ii-chapter-4-1il7), business logic in the UI, is the failure _core and shell_'s last rule names, and the [ubiquitous language](https://www.martinfowler.com/bliki/DomainDrivenDesign.html) is its naming rule.
  - **Fowler's [anemic domain model](https://www.martinfowler.com/bliki/AnemicDomainModel.html)** reads at first like a case against `src/domain/`'s data and functions. The critique assumes objects carry behaviour; [OO purity isn't required](https://blog.codecentric.de/en/2019/10/ddd-vs-anemic-domain-models), and Scott Wlaschin's _Domain Modeling Made Functional_ (2018) makes types plus pure functions the intended shape. That book is from the session's own knowledge; the search didn't find it. What survives of Fowler's point is the risk _core and shell_ guards against: domain logic leaking into the shell.
- **Out of the Tar Pit:** Ben Moseley and Peter Marks (2006), after Fred Brooks's "No Silver Bullet" (1986). Essential state and logic are the users' problem itself, everything else is accidental, and state, in the authors' belief, is "the single biggest remaining cause of complexity in most contemporary large systems" ([paper](https://curtclifton.net/papers/MoseleyMarks06a.pdf); [summary](https://www.recurse.com/blog/51-paper-of-the-out-of-the-tar-pit), [notes](https://matkosoric.github.io/essay/out-of-the-tar-pit)). _Core and shell_'s test, "whether the rule would exist with no React, no Yjs and no network", is this document's adaptation of its essential/accidental split, with UI and outside services as the paper's separate part for interfaces to the outside world, and storage, which the paper counts as accidental, kept with them as needed machinery, and _contained state_'s "don't store a value you can compute" is its rule against accidental state that's derived from other state.
- **Stateless first:** no source names it as a principle. The nearest is stateless service design, as in AWS's [Well-Architected framework](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_mitigate_interaction_failure_stateless.html), which asks that systems "either not require state, or should offload state", so the state that must persist is offloaded rather than removed. So _contained state_ keeps long-lived state in the shell rather than banning it.
- **The rule of least power:** Tim Berners-Lee's [Principles of Design](https://www.w3.org/DesignIssues/Principles) (1998), part of his Design Issues notes, which the TAG's finding cites as "Axioms of Web Architecture",, formalised by the W3C Technical Architecture Group as [The Rule of Least Power](https://www.w3.org/2001/tag/doc/leastPower.html) (2006): the more a language can do, the harder it is to tell what a program in it does. The rule against moving branches into a lookup table, a table of functions or a membership test, is the owner's, from #81 and #82, as [Where two principles meet](#where-two-principles-meet) records.
- **Progressive complexity:** Krzysztof Cwalina's ["progressive APIs"](https://learn.microsoft.com/en-us/archive/blogs/kcwalina/book-progress-and-progrssive-apis), and Lea Verou's ["In the economy of user effort, be a bargain"](https://lea.verou.me/blog/2025/user-effort/), on Alan Kay's "simple things should be simple, complex things should be possible". It's _earned complexity_'s rule to default each option to what most callers want.
- **Essentialism:** Greg McKeown's book, as practitioners apply it to software: start simple and evolve ([DZone](https://dzone.com/articles/what-is-essentialism-and-how-does-it-make-software-more-efficient)).
- **Avoid hasty abstractions:** the owner, on [#108](https://github.com/DetweilerRyan/split/pull/108#issuecomment-7138995165): "let's avoid hasty abstractions by isolating and encapsolating early/immature decomposed logic/behaviour locally". It echoes Kent C. Dodds's [AHA Programming](https://kentcdodds.com/blog/aha-programming) and Sandi Metz's [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction): "duplication is far cheaper than the wrong abstraction".

- **Matt Pocock on seams:** "One adapter means a hypothetical seam. Two adapters means a real one" ([codebase-design skill](https://www.aihero.dev/skills-codebase-design)). The owner asked for it to be folded into _earned complexity_'s test for an injection point ([former term](#injection-point-renamed)).

### Added on #115

At the owner's request, after research on 2026-11-24 into Kent C. Dodds, Uncle Bob, agentpatterns.ai and Matt Pocock: "yes, add 5 and 6 and fold in Pocok's seam wording" ([recorded](https://github.com/DetweilerRyan/split/pull/115#issuecomment-7141646823)).

- **_Deep modules_:** John Ousterhout, _A Philosophy of Software Design_ (2018), from the session's own knowledge. Matt Pocock, in [How to make codebases AI agents love](https://www.aihero.dev/how-to-make-codebases-ai-agents-love), says a codebase, "way more than your prompt or your `AGENTS.md` file, is the biggest influence on AI's output", and describes a deep module as "lots of implementation controlled by a simple interface". From his [codebase-design skill](https://www.aihero.dev/skills-codebase-design):
  - **The deletion test:** if the complexity disappears with the module, it was a pass-through; if it reappears across the callers, it was hiding real complexity.
  - **"The interface is the test surface".**
  - **An interface includes its invariants, ordering constraints and error modes,** not only its types.
- **The definition of a deep module** moved here from testing conventions, at the owner's request: "i'd rather have testing-conventions.md link to princple 5 in this doc". [Feature testing conventions](testing/feature-testing-conventions.md#feature-contracts-for-deep-modules) keeps how a deep module is tested, and that whether one is deep is the owner's call. The definition is general because the owner asked, in [review on #66](https://github.com/DetweilerRyan/split/pull/66#discussion_r4668015827), for more than the first draft's dev tools:
  - "make it clear that not all deep modules are dev tools";
  - "in the future some deep modules may be a simplified abstraction of encapsulated complex code who's bdd tests can't necessary be run e2e".
- **The deletion test isn't the deep-module decision.** It asks whether any module earns its place. Whether a module is deep, so that its contract gets features, stays the owner's call, as the owner said on #66: "in lieu of measuring the complexity ratio we'll just have to leave the deep module distinction to a judgment call made by the owner with input from an agent".
- **Errors that say what to do,** in _deep modules_: agentpatterns.ai's [harness engineering](https://www.agentpatterns.ai/training/copilot/harness-engineering/) says Copilot "reads the error message literally and attempts the fix it suggests", so the message decides whether it corrects itself; applying that to any agent is this document's reading. The page contrasts "Use `AppError` from `src/errors/` instead of raw `Error`" with "Unexpected error throw". Jakob Nielsen's ninth usability heuristic says the same of error messages for people: they should "precisely indicate the problem, and constructively suggest a solution" ([Nielsen Norman Group](https://www.nngroup.com/articles/ten-usability-heuristics/)). On 2026-11-24, oxCrap's findings and the repository's lint plugins already worked this way.
- **_Honest types_:** "make illegal states unrepresentable" is Yaron Minsky's phrase, from [Effective ML Revisited](https://blog.janestreet.com/effective-ml-revisited/), where a record of optional fields becomes one variant per state; he has said he coined the phrase, but "the idea is of course much older" ([quoted by Kent C. Dodds](https://kentcdodds.com/blog/make-impossible-states-impossible)). "Parse, don't validate" is Alexis King's [essay](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/) of 2019: a parser "consumes less-structured input and produces more-structured output", at "the boundary of your system". The flag-argument rule is mostly Martin Fowler's [Flag Argument](https://martinfowler.com/bliki/FlagArgument.html), with its exception: a boolean passed through from data, such as a checkbox's value, "has some justification". Fowler's alternatives are separate methods, a private flag method behind them, or working the choice out from the data; taking a member of a union instead is this document's own option. Using a union even for two cases is this document's reading of the owner's request on #115, to avoid booleans in favour of discriminator fields, not a source's; it's scoped to a value's state or kind, so plain yes-or-no facts stay booleans. On 2026-11-24, types and schemas' brands, parsed once where an id entered, already applied the second half. Parsing once where a value enters came, on [#183](https://github.com/DetweilerRyan/split/issues/183#the-rule), to cover every value whose validity is a business rule, through a codec, as [types and schemas' sidecar](types-and-schemas.meta.md#values-with-rules) records. So _honest types_ points there.
- **On 2026-11-24, [#119](https://github.com/DetweilerRyan/split/issues/119) enforced part of _honest types_.** It turned on `noUncheckedIndexedAccess` in `tsconfig.json`, which types an indexed read as possibly `undefined`, which it is whenever the index is missing. It also turned on `typescript/no-non-null-assertion` in `.oxlintrc.json`, outside tests, which stops a `!` claiming the value anyway. How to handle such a read is in [types and schemas](types-and-schemas.md#indexed-reads-and-), and the decision behind both in [its sidecar](types-and-schemas.meta.md#indexed-reads-and-).
- **Already covered, so not added:** Kent C. Dodds's [AHA](https://kentcdodds.com/blog/aha-programming) ("Avoid Hasty Abstractions") and [colocation](https://kentcdodds.com/blog/colocation), which are _earned complexity_; Uncle Bob's Dependency Rule, "Source code dependencies must point only inward, toward higher-level policies" ([Clean Architecture](https://www.informit.com/articles/article.aspx?p=2832399)), which is _core and shell_ with dependency direction; and agentpatterns.ai's directory structure as architecture, which on 2026-11-24 was code layout with the rev-dep rules.
- **Turned down, as each conflicts with a decision here:**
  - **The Boy Scout Rule,** "leave the code cleaner than you found it", against the document's rule not to reshape code a task doesn't touch, and the over-application that [Evaluating AGENTS.md](https://agentpatterns.ai/instructions/evaluating-agents-md-context-files/) warns of.
  - **DRY as a rule,** which AHA warns against applying dogmatically, and _earned complexity_'s "two similar pieces of code are cheaper than the wrong shared one".
  - **Small functions, or a length limit,** such as harness engineering's "Functions must not exceed 50 lines". [CRAP testing practices](testing/crap-testing-practices.md) splits a function only where the split reads better, and oxCrap measures complexity instead.
  - **Role-suffix naming,** such as `*.service.ts` and `*.repository.ts`, from harness engineering. It groups code by technical role, which cuts across code layout's colocation with the module it serves.
- **SOLID** was first turned down for its object-oriented framing. The owner pushed back: "the principles may be commonly described in OOP terms but they apply outside of OOP and are particiularly relevant with the proper and advanced use of typescript interfaces". So each letter went into the principle it sharpens, named in a parenthesis there, since a model already knows them by name:
  - **Single responsibility** is _deep modules_', in Robert Martin's own reading: "Gather together the things that change for the same reasons. Separate those things that change for different reasons", because "the reasons for change are _people_" ([The Single Responsibility Principle](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html), 2014). His example is an `Employee` class whose pay, hours report and database code are asked for by the CFO's, COO's and CTO's people, so they belong apart. _Clean Architecture_ puts it as "a module should be responsible to one, and only one, actor" ([Wikipedia](https://en.wikipedia.org/wiki/Single-responsibility_principle)). He scopes it to modules. _Clean Architecture_, [chapter 7](https://www.oreilly.com/library/view/clean-architecture-a/9780134494272/ch7.xhtml), keeps "A function should do one, and only one, thing" as a separate rule. That the book then says this isn't the single responsibility principle is from the session's own knowledge of it, not a page read.
  - **Liskov substitution** is _deep modules_' too, read for structural types: anything that implements an interface keeps the contract its callers rely on, as Matt Pocock's interface includes invariants and error modes. Liskov and Wing require the whole specification, so letting a test's fake keep only the part the code under test relies on is this document's narrowing; a fake of a `Pick`ed interface keeps all of it.
  - **Interface segregation and dependency inversion** are _core and shell_'s, and they're different things. Interface segregation is depending on no more than the code uses, as `useActiveIdentity`'s `Pick<RoomProvider, 'setIdentity'>` did on 2026-11-24. That `Pick` segregates without inverting, which [#369](#dependency-inversion-below-a-root-369) made not enough on its own on 2026-12-11. Dependency inversion is about who owns the interface, and what it depends on: "High-level modules should not import anything from low-level modules", "Abstractions should not depend on details", and "the abstracts are owned by the higher/policy layers" ([Wikipedia](https://en.wikipedia.org/wiki/Dependency_inversion_principle)). On 2026-11-28, `useExchangeRate`'s `FetchRate` was an example: the hook declared it in its own terms and imported nothing from `src/services/`, and `RoomViewRoot`, the room's composition root, passed in `getExchangeRate`. The first draft credited the `Pick` to both. The second named `useIdentity`'s `IdentityProvider`, which the final check found was built from `src/sync/`'s own types and imported them, so it inverted ownership but not dependency.
  - **Open-closed** is in _deep modules_ too, and [Open-closed against least power](#open-closed-against-least-power) says why it reads that way.

### Names, and the owner's review on #115

- **Each principle has a name,** at the owner's request ([comment](https://github.com/DetweilerRyan/split/pull/115#discussion_r4685752566)): "i like that the title for each principle is a command. i also know that referring to the principles via their title (the full command is cumbersome). I'm also not a big fan of referring to principles by their number alone since a number does not invoke the meaning of the principle on it's own." The numbers and the commands stay.
  - **Each name is short, and established where a term exists,** so it brings in what a model already knows: _core and shell_ is functional core, imperative shell; _least power_ is the rule of least power; _deep modules_ is Ousterhout's. _Contained state_, _earned complexity_ and _honest types_ name the rest by what they ask.
  - **References use the name,** in this sidecar and in the documents that link here, not the number.
- **Single responsibility, corrected** ([comment](https://github.com/DetweilerRyan/split/pull/115#discussion_r4685671079)): "the single responsibility principle is difficult to get right. do some web research on it". The first wording's test, "if you can't name its concern without 'and', it has two", was "do one thing", a common misreading. It's now Martin's: what changes for the same reasons, gathered, and the reasons are whoever asks for the change. The sources are above, under SOLID.
- **Booleans and discriminator fields** ([comment](https://github.com/DetweilerRyan/split/pull/115#discussion_r4685631354)): "id add in the bit about avoiding Booleans and the use of discriminator fields", then, [in reply](https://github.com/DetweilerRyan/split/pull/115#discussion_r4685696420), "maybe my recommendation belongs in principle 6 instead of here. your call". It went in _honest types_, beside the union rule it extends, and _least power_'s `switch` rule refers to it by name:
  - a union with a named discriminator field, even for two cases, so a third needs no change of shape;
  - no flag argument: Martin Fowler's [Flag Argument](https://martinfowler.com/bliki/FlagArgument.html) prefers `regularBook(martin)` to `book(martin, false)`, since the call should say what it does.
- **`ReceiptStore`'s own bullet went** ([comment](https://github.com/DetweilerRyan/split/pull/115#discussion_r4685612935)): "i'm not sure this line is really needed here. does it materially help an agent follow this principle? is it meant to be an example?" It wasn't an example. It carried two rules from the old Code style section: another class needs the owner's approval, and a kept class has a disable. The first is a boundary, so it joined the classes rule. The second is `AGENTS.md`'s rule for any disable, and on 2026-11-24 lint reported the class, so it went.

### Every point checked against its sources, on #115

At the owner's request ([recorded](https://github.com/DetweilerRyan/split/pull/115#issuecomment-7143085638)): "since you understandably got the details of the single responsibility princple wrong, can you go ever each and every point under each princple and research them to be sure that they are accurate and correct". Six fact-checkers, one per principle, read the primary sources and the code on 2026-11-24. What they changed:

- **_Core and shell_'s command no longer says "accidental machinery".** In [Out of the Tar Pit](https://curtclifton.net/papers/MoseleyMarks06a.pdf), accidental is "complexity with which the development team would not have to deal in the ideal world", such as "performance issues" and "suboptimal language and infrastructure", and the interfaces to the outside world are a separate, required part. The paper keeps the interfaces to the outside world as a separate part of its design, and puts physical storage in its accidental part: "the accidental aspects of storage". Calling UI, sync and storage "the machinery around" the essential logic, needed rather than accidental, is this document's reading, and on storage it departs from the paper. Gary Bernhardt's split is pure against impure, and his core holds UI decisions too, so the shell now keeps "decisions out of it where you can", with a machinery-only decision written as a pure function beside its shell code.
- **_Core and shell_'s example** used fields `ReceiptItem` didn't have, and pointed to a per-item helper that would have diverged from `computeReceiptMath`'s split in minor units. It then called `computeReceiptMath`. On 2026-12-11 it became a made-up one about a booking's refund, from the owner's rule against examples from the codebase, which [single source of truth's sidecar](../prose/single-source-of-truth.meta.md#referencing-code) records.
- **Existing code doesn't all follow the principles.** On 2026-11-24, `createRoomId` called `crypto.randomUUID()`, until #292 on 2026-12-09. `localeCurrency` read `navigator`, until #116 passed the language in, later on 2026-11-24. `RoomSnapshot` carried sync fields, and `useActiveIdentity` read saved identities from storage directly. So the document says to follow the principle, not the nearest example.
- **_Contained state_:**
  - Tar Pit calls state "the single biggest remaining cause of complexity", beside control flow and code volume, and asks for state to be avoided and separated, so the intro says both.
  - A cached copy is allowed for speed as well as stability, rebuilt with its source, as the paper keeps derived state for performance and React's [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore) wants "a cached last snapshot".
  - The receipt's data is essential state, so only how it's stored and synced is the shell's. On 2026-11-24, `ReceiptStore` turned the Yjs document, which `createProvider` got from Liveblocks or created, and shared, into a `RoomSnapshot`. The first wording said the document was "behind one module", which it wasn't.
- **_Least power_:**
  - The [rule of least power](https://www.w3.org/2001/tag/doc/leastPower.html) is about choosing among languages for the Web, so applying it within one language is now stated as a borrowing.
  - The ranking of constructs is this document's own, building on the owner's lookup-table rule from #81; no source gives it. "Dynamic dispatch" left the list, since calling an interface passed in is dynamic dispatch too.
  - A `Set`'s membership test is a branch, not data. On 2026-12-08, [#263](https://github.com/DetweilerRyan/split/issues/263) made it one branch, whatever the table's size, as [oxCrap counts it](../../scripts/oxcrap/oxcrap.meta.md#a-membership-test-adds-1).
- **_Earned complexity_:**
  - Metz's abstraction was extracted from duplication, so the cost she names is bending it once uses stop fitting, not making it early. The intro now says that.
  - "A second caller" is now one that needs the same behaviour. That threshold is this document's own: the [rule of three](<https://en.wikipedia.org/wiki/Rule_of_three_(computer_programming)>) waits for three instances of similar code, and AHA waits "until you feel pretty confident that you know the use cases". This one is lower in count, and stricter in kind.
  - Pocock counts a test's fake as an adapter.
  - YAGNI doesn't apply to refactoring ([Fowler](https://martinfowler.com/bliki/Yagni.html)).
  - oxCrap's default is the fullest count, so options default to "what most callers want", not "the simple case".
- **_Deep modules_:**
  - The single responsibility example now names people, as Martin does, not concerns.
  - Liskov and Wing's behavioural subtyping requires the whole specification. The document lets a fake keep only the part the code under test relies on, as this repository's `vi.fn()` fakes did, and marks that as its own narrowing (above, under SOLID).
  - Protected variation, Alistair Cockburn's pattern as [Larman](https://martinfowler.com/ieeeSoftware/protectedVariation.pdf) reads it, is about predicted variation, so "two or more implementations" is marked as this document's narrowing, from Pocock, with a test's fake counting. The caution against protecting what may never vary is Larman's own: "Sometimes, the cost of speculative future proofing to achieve these goals outweighs the cost incurred by a simple, highly coupled 'brittle' design that is reworked as necessary in response to true change pressures."
  - A pass-through is removed, so callers use what it wraps. Pocock's deletion test only finds a pass-through; the fix is from Ousterhout's _A Philosophy of Software Design_, which offers exposing the lower module to callers as one of three fixes, with moving the work and merging the modules. That's from the session's own knowledge of the book, not a page read. The first wording, "fold it into its caller", was the merging one.
  - The precedence between least power and deep modules now splits by where a set varies, since deep modules moves even a closed set when its `switch` recurs.
- **_Honest types_:** the flag-argument rule keeps Fowler's exception, the two-case union rule is scoped, and the "wrong" example's fields are readonly, so it shows one fault, not two.

- **A final round,** by three fresh fact-checkers on 2026-11-24, at the owner's request: "run one final round of checks to confirm your rewrites". It found:
  - `useIdentity`'s `IdentityProvider` wasn't dependency inversion;
  - the state rule covered UI state that lives in hooks;
  - the "wrong" example's comment didn't match its code;
  - a gap on tables of plain values;
  - a misquotation of Out of the Tar Pit;
  - stale or overstated lines in this sidecar, on the rule of three, Liskov, Ousterhout, Repeated Switches and the precedence.

  Each is corrected above.

- **A third round,** by three more fresh fact-checkers on 2026-11-24, at the owner's request: "run another fresh round". It found:
  - in the document:
    - the state rule would have moved `src/services/`'s exchange-rate cache into `src/sync/`;
    - "pass effects in" read as unconditional;
    - Tar Pit's belief was stated as fact;
    - "never in place of branches" contradicted the new allowance for a `switch` that only picks a plain value;
    - the two "second implementation" triggers were worded differently;
  - in this sidecar:
    - a draft W3C link;
    - AHA said to argue against DRY;
    - a registry called "the usual way";
    - an unsourced "ceremony, not design";
    - Pocock credited with Ousterhout's fix;
    - Larman's "essentially equivalent" overstated;
    - the union option credited to Fowler;
    - a misquotation of the document.

  Each is corrected above.

- **A fourth round,** by three more fresh fact-checkers on 2026-11-24, at the owner's request: "another fresh round". It found six problems.
  - **In the document:** "the rest is tested with plain fakes", against testing conventions' rule to fake only what can't run.
  - **In this sidecar:**
    - AWS's page never says "hybrid";
    - the screencast says "often" about test doubles, and the Wlaschin link is notes on his talk;
    - Tar Pit's belief was still stated as fact here, and its classification was said to be this document's test;
    - refactoring.guru was credited with 8th Light's point;
    - _Clean Architecture_'s "do one thing" rule had no source for its quotation.

  Each is corrected above.

- **A fifth round,** by three more fresh fact-checkers on 2026-11-24, at the owner's request: "run another one". It found ten problems.
  - **In the document:** the trigger "a second implementation lives outside the module" didn't say of what. A test's fake of `RoomProvider` already lives outside its module, so it now says "of those cases".
  - **In code layout:** the hook rule credited _core and shell_ with a rule it doesn't make. Code layout's own rule, from #93, is stricter, and now says so.
  - **In this sidecar:**
    - Dodds's AHA and colocation were cited to a podcast summary that mentions neither;
    - Larman's condition for applying protected variation was quoted as his caution against it;
    - the document's own narrowing of repeated switches carried the sources' citations;
    - Fowler's alternatives to a flag argument were understated;
    - Martin's `Employee` is a class;
    - core and shell's snippet isn't invented;
    - Tar Pit was credited with this document's reading of the UI and sync;
    - the shell rule was described as it first read.

  Each is corrected above.

- **A sixth round,** by three more fresh fact-checkers on 2026-11-24, at the owner's request: "run another one". It found nothing wrong in the document, and seven problems in this sidecar:
  - Tar Pit does name storage, as accidental;
  - two lines described code layout's hook rule as it read before the fifth round;
  - `createProvider` got the Yjs document from Liveblocks when it was configured;
  - the sources on repeated switches don't mention modules at all;
  - oxCrap adds 1 for a call through a registry;
  - harness engineering's "reads the error message literally" is said of Copilot.

  Each is corrected above.

- **A seventh round,** by three more fresh fact-checkers on 2026-11-24, at the owner's request: "keep running rounds until the sidecar is clean". It found nine problems in this sidecar, and none in the document:
  - the classes plan's wording on #83 was quoted as the owner's;
  - the plugin's size was understated;
  - the Tar Pit quotation was cited to pages without it;
  - Pocock's subject is the codebase, not its design;
  - `createProvider` used several conditions;
  - protected variation is Cockburn's pattern;
  - "prefer plain data to code" isn't the document's wording;
  - agentpatterns.ai's subject is instruction-tuned models;
  - its "treat every instruction" is the page's explanation of what the studies measured.

  Each is corrected above.

- **An eighth round,** by three more fresh fact-checkers on 2026-11-24. It found nine problems in this sidecar, and none in the document:
  - the plugin imports a type;
  - two more places took the classes plan's wording on #83 for the owner's;
  - the owner's lookup-table rule, from #81, covers membership tests too, and was quoted in the agent's words;
  - the entry on injection points ([former term](#injection-point-renamed)) contradicted the one beside it;
  - InfoQ's "a bit overstated" was shortened;
  - a pointer named the wrong section;
  - System Prompt Altitude's "gives the agent no real constraint" lost "the agent".

  Each is corrected above.

- **A ninth round,** by three more fresh fact-checkers on 2026-11-24. It found five problems in this sidecar, and none in the document:
  - `max-classes-per-file` can be set to 0, and the real gap is that it can't exempt an `Error` subclass;
  - the owner never ruled out a dependency for the classes rule on #83, whose first plugin didn't load;
  - "Lookups and Set.has" was chosen on #81, not #82;
  - oxCrap also counts a table added to at a file's top level;
  - a union for two cases was this document's reading of the owner's request, not the request.

  Each is corrected above.

- **A tenth round,** by three more fresh fact-checkers on 2026-11-24. One of its three parts came back clean. It found four problems in this sidecar, and none in the document:
  - the test was quoted in a recorded comment's words, not the document's;
  - a link to `oxcrap.meta.md` went to the section on the owner's lookup-table rule from #81, not the one on plain values;
  - the owner's request for the open-closed research had never been recorded on #115, so it now is;
  - "above plain code" read as the reverse of _least power_'s order.

  Each is corrected above.

- **An eleventh round,** by three more fresh fact-checkers on 2026-11-24. One of its three parts came back clean. The other two found one problem, the same one, in this sidecar: the late record of the owner's request for the open-closed research had never been posted, because the command that posted it failed, and the link went to another comment. The record is now [posted](https://github.com/DetweilerRyan/split/pull/115#issuecomment-7144965111), and the link below points to it.
- **A twelfth round,** the last, by three more fresh fact-checkers on 2026-11-24, after the owner's "you can stop after this round". One of its three parts came back clean. It found three problems in this sidecar, and none in the document:
  - Berners-Lee's page is titled "Principles of Design";
  - _least power_ refers to _honest types_ by name, not by a link;
  - the owner's second review comment was linked to the first.

  Each is corrected above.

### Open-closed against least power

Researched on 2026-11-24, at the owner's request, "do some web reserach on the push and pull of O vs princple 3" ([recorded late](https://github.com/DetweilerRyan/split/pull/115#issuecomment-7144965111)). Decided ([recorded](https://github.com/DetweilerRyan/split/pull/115#issuecomment-7141937446)): "yes, write it into 115 that way. i'd also soften the ban on a lookup registry. it's use should be rare becuase it's inherit complexity is high (it's very dynamic at runtime) so the complexity of the probelm should be sufficient to nececitate it".

- **They pull apart because of the expression problem.** Philip Wadler named it in [1998](https://homepages.inf.ed.ac.uk/wadler/papers/expression/expression.txt): code extends by new cases or by new operations, and no ordinary design makes both cheap ([Wikipedia](https://www.wikipedia.org/wiki/Expression_problem), [Eli Bendersky](https://eli.thegreenplace.net/2016/the-expression-problem-and-its-solutions/)). A union with a `switch` makes a new operation one function and a new case an edit to every `switch`. An interface makes a new case one implementation and a new operation an edit to every implementation. Open-closed picks the new-cases axis.
- **Open-closed read as protected variation.** Bertrand Meyer's 1988 principle was about implementation inheritance, and Robert Martin's 1996 reading about abstract interfaces. Craig Larman, in [IEEE Software](https://martinfowler.com/ieeeSoftware/protectedVariation.pdf) (2001), argued that open-closed is "essentially equivalent" to Alistair Cockburn's protected variation: find the points of predicted variation, and put a stable interface around them ([Wikipedia](https://www.wikipedia.org/wiki/Open/closed_principle)). Jon Skeet [argued](https://codeblog.jonskeet.uk/2013/03/15/the-open-closed-principle-in-review/) that protected variation is the clearer statement, and Martin conceded that his definition was "a bit overstated" ([InfoQ](https://www.infoq.com/news/2013/05/open-closed-principle-challenged)). Read that way, it asks for an interface where variation is real, which _earned complexity_'s seam test decides: "predicted" variation is narrowed to variation that's there.
- **The trigger to move a `switch` to an interface is repetition.** Fowler's _Refactoring_ (2nd edition) renamed the smell "Repeated Switches" ([InformIT](https://www.informit.com/articles/article.aspx?p=2952392&seqNum=12)): the same conditional switching logic in several places, not one `switch`. This document narrows that to two or more modules, so a `switch` repeated within one module stays; that narrowing is its own: the sources speak of the same switch in different places, with no limit to separate modules. [8th Light](https://8thlight.com/insights/conditionals-arent-evil-unless-you-duplicate-them) makes the general point, that a single conditional is fine and a duplicated one isn't: "A change to one of the duplicated conditionals means changing all of the others." [refactoring.guru](https://refactoring.guru/smells/switch-statements) names scattered copies of one `switch` as a cause, and leaves a `switch` that "performs simple actions" alone; this document's own view is that replacing a single stable `switch` with a hierarchy adds ceremony, not design.
- **In TypeScript, a closed set you own suits a union and an exhaustive `switch`.** A `never` check makes the compiler list every `switch` a new case must reach, so editing them is safe ([TkDodo](https://tkdodo.eu/blog/exhaustive-matching-in-type-script); [typescript-eslint's `switch-exhaustiveness-check`](https://typescript-eslint.io/rules/switch-exhaustiveness-check/)). An open set that others extend suits an interface or a registry ([discriminated unions over subclasses](https://dev.to/gabrielanhaia/the-strategy-pattern-in-typescript-discriminated-unions-beat-subclasses-17na)).
- **Why the registry is allowed but rare:** the usual way to make a `switch` open-closed is polymorphism, Fowler's "Replace Conditional with Polymorphism": an interface, with no keyed lookup. Another way is a registry, a table of handlers keyed at run time. That's a lookup table of functions, which the owner's lookup-table rule from #81 had banned outright, so the interface comes first. The owner then softened the ban: a registry is among the most dynamic constructs, so it needs a problem complex enough to need it, such as cases added at run time by code the module can't know about. The comment beside one says why nothing weaker works, so a reviewer can check the claim. On 2026-11-24, oxCrap didn't count a registry filled at run time, beyond adding 1 for a call through a computed member. It [counted only](../../scripts/oxcrap/README.md#how-oxcrap-scores) a module-level table built from literals or added to at the top level, and a table any function changes is state. So the comment is the real check.
- **`RoomProvider` showed both sides,** in `src/sync/yjsProvider.ts` on 2026-11-24. Callers depended on its interface, which tests faked, so they didn't change when the backend did. Inside `createProvider`, plain conditions on one closed choice picked Liveblocks or WebRTC. The first wording said it "does both", which a review found wrong: it had one real implementation, and no `switch` that recurs. On 2026-12-11 the document's example became a made-up payment gateway, from the owner's rule against examples from the codebase. On 2026-12-11, [#369](#dependency-inversion-below-a-root-369) made the room's components and hooks declare their own interfaces, which the store and provider fit.
- **The loophole the review found:** narrowing the lookup-table rule to "to shorten it" let an agent over the CRAP limit call its table a registry. So _least power_ names the CRAP limit, and "whether or not it's called a registry". Both halves of the snippet, each a whole function, were compiled on 2026-11-24 with the repository's TypeScript, with `addItem` and `removeItem` taking the whole `Action` (typed for one case each, the "wrong" half fails to compile, which is another of its faults), and a copy of the `switch` missing a case fails with "is not assignable to type 'never'". The first version wasn't a function, so it didn't compile as written.

## Where two principles meet

- **1 over 4 for a business rule** was already [code layout](code-layout.md)'s rule: a business rule goes in `src/domain/` "even when only one component uses it today". Without the precedence, _earned complexity_'s "beside its one user" would contradict it.
- **A collaborator, store or service of code inverted for a collaboration test had no default until 2026-12-11.** Since then, any configuration value, service or collaborator passed in has none, as [Composition roots' sidecar](composition-roots.meta.md#what-a-root-passes-down) records. For the collaboration-test case, the owner chose true dependency inversion, with no defaults, on #159, and then that a container's store be injected as an interface. The reasons and sources are in [collaboration testing conventions' sidecar](testing/collaboration-testing-conventions.meta.md#collaboration-and-contract-tests). Its last sentence, that a hook not inverted for one may default a browser global, was dropped on [#286](https://github.com/DetweilerRyan/split/issues/286), when React's rules came to ban such a default, as [React's sidecar](react.meta.md#browser-apis) says. An interface declared for inversion isn't counted as a seam, because it's how the code states what it needs, not a second implementation guessed at; the owner's reason, that not every store can run in memory, is why a fake may implement it.
- **Passing an effect in isn't an injection point ([former term](#injection-point-renamed)).** _Core and shell_, and testing conventions for other new code "where it costs little" until 2026-12-11, asked for an effect to be passed in as an argument. _Earned complexity_ limits injection points, which swap a whole collaborator. Without that line, a review found three different thresholds for injecting something. `RoomView`'s `parts` were the owner's exception on #93, from 2026-11-24. On 2026-11-26, #159 made them an example of the collaboration tests that collaboration testing conventions describe, whose collaboration test earns its collaborators' parameters as a set. On 2026-11-28, [#165](https://github.com/DetweilerRyan/split/issues/165) renamed them `slots`.
- **_Least power_ and _earned complexity_ don't conflict on injection points ([former term](#injection-point-renamed)).** _Least power_ ranks an interface passed in after plain data, a pure function and a `switch`, and before a registry. When it swaps a whole part, it's an injection point, and _earned complexity_ says when one is needed: a test or a second caller. Passing an effect in is _core and shell_'s, as the entry above says.
- **_Least power_'s lookup-table rule covers tables of functions and membership tests,** not only tables of functions. The owner's rule, on #81, was that moving a `switch` "into a runtime data structure is never the right solution", and on #81 the owner chose that oxCrap count "Lookups and Set.has", and on #82 that a table of plain values counts nothing, so it counts both. A table of plain values read for its value is data, which oxCrap's README says "adds nothing", so a `switch` that only picks a value may become one; [`oxcrap.meta.md`](../../scripts/oxcrap/oxcrap.meta.md#lookup-tables-dont-lower-a-score) has the #81 rule, and [Lookup tables count](../../scripts/oxcrap/oxcrap.meta.md#lookup-tables-count) the decision on plain values. So _least power_'s preference for declarative config and plain data over code stops short of replacing branches. On #115 the owner softened it for one case, the registry, as [Open-closed against _least power_](#open-closed-against-least-power) says. Turning a `switch` into a table to shorten it, or to pass the CRAP limit, is still ruled out. On 2026-12-08, [#263](https://github.com/DetweilerRyan/split/issues/263) made oxCrap count a membership test as [one branch](../../scripts/oxcrap/oxcrap.meta.md#a-membership-test-adds-1), so moving a chain of conditions into a `Set` lowered its score. This rule, not oxCrap, rules that move out.
- **_Least power_ and _deep modules_ split a set of cases by where it varies:** a closed set handled in one module stays a `switch`, and one whose `switch` recurs across modules, or with a second implementation of those cases outside the module, becomes an interface. So open-closed and _least power_ each have their own ground, and neither is an exception to the other. The first wording split by whether the set is closed, which contradicted _deep modules_' own rule.
- **Functions over classes is _contained state_'s,** not _least power_'s, though the owner's reason on #81 touches both: "stateful OOP" is about state, and "less dynamic" about power. One home keeps it from being stated twice.

## Earned complexity's enforcement

- **"Keep code beside its one user" is checked for the shared UI folders.** On 2026-11-24, #118 made `npm run lint` fail a module in `src/components/` or `src/hooks/` that wasn't imported from two or more folders, leaving tests out. What counts as a user, and why, is in [code layout's sidecar](code-layout.meta.md#shared-folders-are-checked).
- **The rest is review's.** On 2026-11-24, no tool here measured whether a layer, option, parameter or injection point ([former term](#injection-point-renamed)) had a current use.

## Earned complexity's duplication test

- **Asked for on [#368](https://github.com/DetweilerRyan/split/issues/368),** after a retrospective on 2026-12-11. By then, [#363](https://github.com/DetweilerRyan/split/pull/363) had removed every clone a jscpd trial found, and the owner had three of its merges undone. _Earned complexity_ said "two similar pieces of code are cheaper than the wrong shared one", but gave no test for telling the two apart.
- **The test is DRY as first stated,** in Andrew Hunt and David Thomas's _The Pragmatic Programmer_ (1999): "Every piece of knowledge must have a single, unambiguous, authoritative representation within a system". DRY is about knowledge, not text. The second edition (2019) makes the same point with code that reads alike but isn't duplication. Both are from the session's own knowledge, not checked against the books.
- **Sandi Metz's [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction)** gives the cost of getting it wrong: "duplication is far cheaper than the wrong abstraction". Her cure is to put the duplication back.
- **"The same reason, at the same time"** is the question [single source of truth](../prose/single-source-of-truth.md#facts-not-text) asks of documents, applied to code.
- **Repetition the compiler checks counts toward keeping both copies,** the [owner's addition](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626584129) of 2026-12-11.
  - **The case:** on 2026-12-11, on #363, a list component typed its props through its row's type. The owner [had it declare its own props again](https://github.com/DetweilerRyan/split/pull/363#issuecomment-7626583408).
  - **Why:** the list composes the rows, so it states its own contract. A change to the row's props fails the list's typecheck, so the copies can't drift apart unnoticed.
- **The `roundMinutes` and `TripCard` "wrong" examples are merges the owner rejected on #363,** with made-up names. One is [a mode option](https://github.com/DetweilerRyan/split/pull/363#issuecomment-7626056386) added only to merge two functions. The other is [props stated in another component's terms](https://github.com/DetweilerRyan/split/pull/363#issuecomment-7626583408).
- **The `BookingPanel` "wrong" example comes from the owner's compose-first decision,** and the `FeeBadge` one from the function decision, both below. The `TripLegend` one is from the owner's decision on #385, also below.

### Not building on a used module's interface: the owner's decisions

All were given in Claude Code sessions on 2026-12-11, and recorded on [#371](https://github.com/DetweilerRyan/split/pull/371), unless an entry gives another date and place.

- **The rule itself:** the owner chose to narrow principle 4's "in its own terms" sentence, and to "keep it in principle 4" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7627646440)). Moving it to _core and shell_ "would stretch #372's dependency-inversion rule beyond injected dependencies into ordinary composition".
- **An is-a wrapper:** in principle 4's exception, a wrapper "means an is-a wrapper" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632557081)). Later: "A field with its own error message is an is-a wrapper", and it "may extend or `Omit` from the element's props" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632737468)).
  - **Sources, checked on 2026-12-11:** [Total TypeScript](https://totaltypescript.com/concepts/react-componentprops-type-helper) and the [React TypeScript Cheatsheet](https://react-typescript-cheatsheet.netlify.app/docs/reference/ComponentProps) extend both host elements' and components' props.
  - [Steve Kinney](https://stevekinney.com/courses/react-typescript/mirror-dom-props) has an `Input` that extends `<input>`'s props and renders its own label and error message.
  - [SitePoint](https://www.sitepoint.com/html-element-extend-properties-typescript), cited for host elements, refused automated fetches with a 403, so it wasn't checked.
- **A composition root may type what it passes by the types its receivers declare** ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632737468)). Fitting implementations to those interfaces "is a root's job". "Principle 4's rule applies to code below a root."
- **Compose first; otherwise declare your own type** ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7633116592)). Only a root and the module that renders the real components into a container's slots may use their receivers' declared types.
  - **Sources, checked on 2026-12-11:** [LogRocket](https://blog.logrocket.com/mitigating-prop-drilling-with-react-and-typescript) presents passing children against prop drilling. [paulund](https://paulund.co.uk/notebook/react/composition-over-prop-drilling-in-react): "If you are passing a prop you won't use at this level, pass a child instead." The owner's comment paraphrased it.
  - [A dev.to article](https://dev.to/haseeb1009/how-to-reuse-components-props-in-typescript-51m4) shows reusing a child's props type, which the owner judged couples the parent to the child.
  - The consumer owns the abstraction under dependency inversion ([Shilkov](https://mikhail.io/2016/05/dependency-inversion-implies-interfaces-are-owned-by-high-level-modules/)), so _earned complexity_ decides this. The proxy refused [Big Nerd Ranch](https://bignerdranch.com/blog/improving-your-object-design-with-dependency-inversion/ppp), so it wasn't checked.
- **Plain data is allowed:** "accept the plain-data fix" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7633709203)).
- **Allow and ban by kind:** "is it possible to move to allowing and banning kinds instead of explicit references" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7634238765)). The owner adopted two banned kinds and allowed everything else. "Tests, stories and test helpers count as roots" is the same decision.
- **Within a layer, the layer's types stand** ([same comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7634238765)). An adapter may hand the layer's types to its library. A deep module's internal layers count only once earned.
  - **Sources, checked on 2026-12-11:** [Manning](https://www.manning.com/preview/clean-applications-with-hexagonal-architecture/chapter-5), [arc42](https://quality.arc42.org/approaches/hexagonal-architecture) and [Netguru](https://www.netguru.com/blog/hexagonal-architecture-ports-adapters-guide) put the strict rule at the core's boundary, with library types in adapters.
  - [Noback](https://www.oreilly.com/library/view/principles-of-package/9781484241196/html/471891_1_En_10_Chapter.xhtml) says code that changes together may depend directly. O'Reilly returned 403, so it wasn't checked.
- **Kind 1 covers only "a child it renders or a hook it calls"** ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7634922062)). This reversed the session's widening to "a function it calls".
  - "For a function, use its named types. A function's named value types are shared vocabulary, not its private interface."
  - "Derive with `Parameters<typeof f>` only in a wrapper that must track that function."
  - **Sources, checked on 2026-12-11:** [LogRocket](https://blog.logrocket.com/?p=213588) redirects to its post on utility types. It says not to derive a type that is "part of a public contract". It gives `Parameters<typeof fn>` for "a wrapper around a function".
  - [An Effective TypeScript summary](https://skills.sh/marius-townhouse/effective-typescript-skills/function-type-expressions) uses `typeof fn` "to match existing function signatures".
  - The owner cited DDD's shared kernel: small, immutable value types shared by caller and callee. The [shared kernel page](https://ahmed-bhs.github.io/hexagonal-maker-bundle/advanced/shared-kernel.html) opened.
  - [Evans's DDD Reference](https://domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf) opened, but the sandbox couldn't extract the PDF's text, so it wasn't checked.
- **Kind 2 holds even when the code also calls the dependency** ([same comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7634922062)). The owner's earlier kind 2 was "a dependency's interface the code only passes on". It was one "the code hands on rather than calls" ([comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7634238765)). The comment records that the owner confirmed the session's change. Its reason: "Passing the dependency on is what counts, so the component declares its own type or composes." [Principle 4](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) states it once.
- **Kind 2 covers any module in another file.** The owner [decided it](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7635417213) on #371. The owner's words: "a store, service or collaborator that the code passes on to any module in another file, whether a child, a hook or a plain function". This reversed the session's narrowing to "child or hook".
  - "A helper in the same module is still the code's own."
  - "Same-layer code stays exempt."
  - "Values passed to functions stay allowed, as shared vocabulary."
  - **Sources, checked on 2026-12-11:** an interface belongs to the code that calls the service, shaped by its role. [Fowler, Role Interface](https://www.martinfowler.com/bliki/RoleInterface.html): "A role interface is defined by looking at a specific interaction between suppliers and consumers."
  - [Greer](https://lostechies.com/derekgreer/2008/12/28/examining-dependency-inversion) ties the interface to "the higher-level component's needs". [Shilkov](https://mikhail.io/2016/05/dependency-inversion-implies-interfaces-are-owned-by-high-level-modules/) is above.
  - The owner's conclusion: "A component that only hands a service on isn't that caller, whatever receives it."
- **A component of ours the code doesn't render: "Ban derived forms only".** The owner [decided it](https://github.com/DetweilerRyan/split/pull/385#issuecomment-7666129861) on #385 in a Claude Code session on 2026-12-13.
  - **The case:** #371's final review found exported props typed `SiblingProps['x']` unclear, where the code doesn't render the sibling. Nothing on `main` did it that day.
  - **Principle 4's headline didn't settle it.** It reads "Don't build a module's interface from that of a child it renders, or what a hook it calls declares for what it receives". A sibling the code doesn't render is neither.
  - **Wrong:** "`ComponentProps<typeof TripMap>`, `Parameters<typeof TripMap>`, or indexing its props type, such as `TripMapProps['zoom']`".
  - **Allowed:** "the whole named `TripMapProps`, which follows the function rule's 'use its named types', as for any function".
  - **Why:** "This keeps the owner's earlier function decision on #371." The banned forms apply to typing exported props.
  - **The session's first wording, in 6c255ad, banned the whole named type too.** It read the headline as covering any component's props. The owner kept the function rule's named types instead.
  - **It sits in the function rule, not in a third banned kind,** so the two kinds stay as the owner decided on #371.

### Not building on a used module's interface: the session's calls

The session made these on #371 on 2026-12-11, and on [#375](https://github.com/DetweilerRyan/split/issues/375) on 2026-12-13, where an entry says so. Each applies the owner's decisions. The owner hasn't ruled on them.

- **Kind 2 covers an interface another module of ours declares,** reading the owner's "from our own layers". On 2026-12-11, `Scheduler` and `Clock` were declared in app modules, and the owner's sort list had them banned. "Another" keeps the code's own declared interface allowed.
- **_Core and shell_ sends a dependency passed on to another file to _earned complexity_.** _Earned complexity_ doesn't send it back. A dependency the code only calls follows _core and shell_.
  - **Its link goes straight to principle 4,** the session's call on #375 on 2026-12-13. Through "When two principles pull apart", a reader needed two links to learn that code inside our own layers is exempt. #371's final review found it.
- **The same-layer exemption covers [our own layers](composition-roots.md#our-own-layers-and-libraries),** linked rather than named. The owner had already decided that `app/api/_<name>/` service modules are among them.
- **A value or vocabulary type stays allowed when a child or hook uses it too, unless that child or hook declares it.** This keeps the plain-data line under kinds. "For what it receives" keeps a hook's own return type allowed. It sorts `DecimalInput`'s own `FieldCommit` as banned, and keeps `children: ReactNode` allowed.
- **The function rule's scope,** the session's calls after #371's reviews on 2026-12-11:
  - **Both banned kinds still win,** or a hook's own receiving type would pass as a function's vocabulary. On 2026-12-11, `IdentityMemory` and `FieldCommit` were such types.
    - **The rule's lead says so,** the session's call on #375 on 2026-12-13. Before, a reader met "use the named value types it declares" as a permission for a hook's, which a later bullet withdrew.
  - **The code's own module is exempt,** since its types change with it. On 2026-12-11, `amount.ts`, `roomSnapshot.ts` and `receiptSeed.ts` in `src/domain/` derived types from their own module.
  - **Roots, tests and code inside our own layers are exempt,** because the exemption is about where the code is. It applies the owner's "within a layer, the layer's types stand". On 2026-12-11, `purchasedAt.test.ts` used `Parameters<typeof …>`.
  - **A type derived from a library's function falls outside it,** and _core and shell_ and [Composition roots](composition-roots.md#our-own-layers-and-libraries) decide whether it's allowed.
    - **Composition roots joined in 19f33d8 on 2026-12-11,** after #371's review of 0374482. It bans types from a library that does I/O, for an effect, store or service. _Core and shell_ leaves to it which libraries count as implementing one.
    - **A pure library data type stays allowed,** as vocabulary.
    - **On 2026-12-11, `scripts/lint/rule.ts` derived `Rule` and `Context` from oxlint's `RuleTester`.** They're framework vocabulary for a lint plugin, under _core and shell_'s library vocabulary bullet.
    - **Until #375, on 2026-12-13, this entry named _core and shell_ alone.** #371's final review found the gap.
  - **On 2026-12-11, `yjsProvider.ts` typed a cache as `ReturnType<typeof createClient>`.** It's allowed because it's inside `src/sync/`.
  - **Only the props, parameters and returns of what a module exports count,** as principle 4's headline is about a module's interface. On 2026-12-11, `scripts/check-entry-imports/run.ts` had `let found: ReturnType<typeof walk>`, a local variable, so it isn't a breaker.
  - **Every derived form counts:** `Parameters`, `ReturnType` and an indexed member. Each would otherwise reopen the private interface the owner's rule closes.
  - **"A wrapper that forwards to it"** keeps that wrapper apart from the is-a wrapper.
  - **For a component, a wrapper that forwards to it is its is-a wrapper,** the session's note on #375 on 2026-12-13. The two terms stay apart for a function or hook, as the entry above keeps them.
- **A type written out in the code's own words is its own.** The compiler checks the fit, which is what the owner's compose-first decision asks.
- **A helper in the same file, whether a component, hook or function, is part of the code, not a receiver,** the session's call. Principle 4's headline says it once, and both kinds point there. Since #375, on 2026-12-13, they name it by its opening words, "Don't build a module's interface". "This bullet's headline" could read as the kind's own lead. This applies the owner's "a helper in the same module is still the code's own". On 2026-12-11, `useExchangeRate` passed `rateFetcher.get` to `showIn`, a function in the same file.
  - **Its types still may not be built from what another file's child or hook declares for what it receives,** matching kind 1. An earlier wording, "a type declared in the code's own module is its own", let in a local alias of a child's props.
  - **It replaces "a helper component in the same file counts as a child".** That came after the review the [owner's plain-data comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7633709203) answers.
- **An alias the code declares doesn't make a derived form its own,** the session's call. Otherwise `export type Code = Parameters<typeof formatFee>[0]` would reopen every derived form the function rule closes.
- **Passing a member that is itself a dependency, such as `store.cancel`, counts as passing it,** the session's call. Otherwise a component could hand on each member and escape kind 2. A data member such as `store.roomId` is a value.
- **A same-file helper's props aren't exported, so the function rule doesn't reach them,** the session's call. It matches the owner's "a helper in the same module is still the code's own".
- **A deep module's earned internal layers never exempt UI code.** Otherwise any UI folder could call itself a deep module's layer and claim the exemption. Principle 4 words the threshold once, and _core and shell_ points there.
- **"Of ours" stays out of kind 1.** It would let a non-wrapper build its props from a library component's props.
- **A private helper function falls under the same-file helper rule.** It replaced the earlier "a private helper function is part of the component that passes the value on".
- **The slot-rendering module counts as the root,** named by its job. The owner's root decision named `roomSlots.tsx` as its example, on 2026-12-11. On 2026-12-12, #370 renamed it `RoomView.slots.tsx`.
- **The child comes in as an element or `children`, or through `slots` for a container.** The owner named `slots` only for a container, and [React](react.md#code-design-principles) makes slots earned.
- **"Is it that element, with extras?"** is the session's wording of the owner's is-a test.
- **_Earned complexity_ now holds the #363 list's case.** The owner gave the reason as dependency inversion, before #372 limited inversion to received dependencies.

### Code that broke the rule on 2026-12-11

[#376](https://github.com/DetweilerRyan/split/issues/376) fixes each one not marked otherwise. They were filed on #374 first, and moved to it on 2026-12-12.

- **`ReceiptEditor`** passed `rateFetcher` and `now` to `useExchangeRate`, typed by `RateFetcher` and `Clock` from `exchangeRateState.ts`.
- **`RoomView.tsx`** passed `scheduler: Scheduler` to `useToast`, and typed `clipboard` as `useSharing.ts`'s `CopyTarget`.
- **`RoomBar.tsx`** passed `scheduler: Scheduler` to `useSettledStatus`.
- **`AmountField`,** in `EditReceiptDrawer.tsx`, declared `onCommit` returning `DecimalInput`'s `FieldCommit`, and forwarded nothing.
- **`useRoomProvider.ts`** passed `RoomPlatform`, which `yjsProvider.ts` declares, through its own helper on to `getRoomProvider`. [#370](https://github.com/DetweilerRyan/split/issues/370) covers it.
- **`useIdentity.ts`** passed `savedIdentity: IdentityMemory`, which `useActiveIdentity` declares, and declared `ParticipantRegistrar = IdentityAnnouncer & {…}`.

### History

Wordings #371 tried on 2026-12-11, each with the reason it went:

- "Let each module state the interface it takes in its own terms, not through another module's type". It forbade a root's fit, an `<input>` wrapper and shared domain types.
- "A wrapper that extends the element it wraps": a card could call itself the map's wrapper.
- "Shared domain types", then "domain types from `src/domain/`" with a closed allowed list: it banned ordinary data props.
- "A module only the root and stories import to render the real components": it fitted any component a page imports.
- "A module it passes something to", including a function it calls. It banned a function's named value types, which the owner counts as shared vocabulary.
- "`src/sync/` and `src/services/`": it left out `app/api/_<name>/` service modules, which are among our own layers.
- "Or in the same non-UI layer": the `src/domain/` cases it was for derive from their own module, and it clashed with "our own layers".

### Clone detectors, tried and rejected

- **The owner's decision, given in a Claude Code session on 2026-12-11** ([recorded on #368](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626990179)). The owner said: "don't use jscpd, or any other clone detector, to find work". The owner judged [#363](https://github.com/DetweilerRyan/split/pull/363) evidence that it's "not only unnecessary but dangerous".
- **The evidence from [#363](https://github.com/DetweilerRyan/split/pull/363), as of 2026-12-11:**
  - the trial found seven groups of clones outside tests;
  - the owner had three merges undone: the end-to-end actor's notes, the exchange rate's mode, and the item list's props;
  - a fourth merge's first version gave a module a lookup table, which _least power_ forbids;
  - the merges that stayed were small, private helpers.
- **Why:** a clone detector measures similar text, while this test is about shared knowledge. Similar-looking text is the case _earned complexity_ warns against merging. A list of clones reads as a to-do list, which pushes towards merging even when each finding is judged.
- **The deferred checker for Gherkin step wording:** [feature testing conventions' sidecar](testing/feature-testing-conventions.meta.md#linting-and-formatting-features) records how this decision bears on it.

## "Injection point" renamed

- **On 2026-12-11, [#372](https://github.com/DetweilerRyan/split/pull/372) renamed "injection point" to "a seam that swaps a whole collaborator".** "When two principles pull apart" defines it once. The owner said `deps` are dependency injection, so "injection point" no longer named only a seam ([note on #371](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7631064300)). Principle 4 took the new term when #371 was rebased that day.
- **Entries in this sidecar dated before that keep the former term,** marked where they use it.

## How the document is written

Researched on [agentpatterns.ai](https://agentpatterns.ai/instructions/) on 2026-11-24, at the owner's request, "to make sure that agents are not overly encoumbered by vegue rules and that as the agent models grow more powerful they remain empowered with clarity from the docs". These are the site's summaries of the studies it cites, not the studies themselves.

- **Principles with a test and a reason, not lists of cases.** From [System Prompt Altitude](https://agentpatterns.ai/instructions/system-prompt-altitude/):
  - the right altitude "tells the agent how to reason, not what to decide for each case";
  - instruction-tuned models "apply stated reasoning to novel inputs rather than pattern-matching enumerated cases";
  - a vague instruction "gives the agent no real constraint", so the model falls back on its defaults.

  So each principle has a concrete test and its reason in a clause, and none says only "write clean code".

- **Only what an agent wouldn't do anyway.** [Evaluating AGENTS.md](https://agentpatterns.ai/instructions/evaluating-agents-md-context-files/): "remove everything the agent can already infer, and keep only what it cannot". So the document doesn't explain the theory behind each idea, which models know. It says what each means here: the test, the folders, and which principle wins.
- **Few instructions.** The same Altitude page cites instruction-following research (arXiv 2507.11538): "even the best frontier models reach only 68% accuracy at a density of 500 instructions". So the document has six principles and three precedence rules. The detailed rules stay in their own documents, read when their trigger fires.
- **A snippet over a paragraph.** [AGENTS.md Design Patterns](https://agentpatterns.ai/instructions/agents-md-design-patterns/): "One real code snippet demonstrating your project's conventions is more reliable than three paragraphs describing them", written as a correct and a wrong version. _Core and shell_, _least power_ and _honest types_ have one each, and all use invented names, so they don't copy code that changes. _Core and shell_'s called the real `computeReceiptMath` until 2026-12-11, so it couldn't drift from the domain's split. It became invented then, from the owner's rule against examples from the codebase, which [single source of truth's sidecar](../prose/single-source-of-truth.meta.md#referencing-code) records.
- **Hard boundaries enumerated, judgment left as principle.** Altitude: "For hard boundaries, enumerate the boundary explicitly even if you also state the principle." The hard boundaries here, no classes, readonly types and the layers, are rules owned by their documents, which lint enforced on 2026-11-24.
- **Scoped to the code a task touches.** The studies Evaluating AGENTS.md reports found agents "running more tests, reading more files, and searching more than the task required", which the page explains as agents that "treat every instruction as equally important". So the document says not to reshape other code to fit the principles unasked.
- **Every vague word given a test.** A fresh-context review of the first draft found "a thin shell" and "as few decisions as it can" with nothing to check them against. So the shell was then defined by _core and shell_'s own test, which a later round changed to keeping decisions out of the shell where it can, with a machinery-only decision written as a pure function beside its shell code. The same review found two false claims, about oxCrap and about doubles, and five restated rules, which were cut or became links. A second review found that the new "don't store what you can compute" rule contradicted `ReceiptStore`'s cached snapshot, so it now allows a cached copy that a reader needs stable.
- **Reasons in the document, a clause each.** [Single source of truth](../prose/single-source-of-truth.md#reasons-live-in-a-metamd-sidecar) keeps reasons in sidecars, "beyond a clause where a rule would be unclear without one". A principle is that case: Altitude's point is that the stated reason is what lets a model apply it to a new case.

### Standing on their own (#347)

- **The direction:** on [#345](https://github.com/DetweilerRyan/split/pull/345), on 2026-12-10, the owner wrote that design principles "should be treated as axioms and should not reference other docs in order to better explain the principles", and asked for this document to follow.
- **Narrowed for the code principles** in a Claude Code session on 2026-12-12, [recorded on #347](https://github.com/DetweilerRyan/split/issues/347): "keep the goal that the code principles read on their own, and allow links to the docs that hold their detailed rules". So, unlike the user-experience principles, these keep their links down.
- **The owner's decisions on [#386](https://github.com/DetweilerRyan/split/pull/386#issuecomment-7666598182),** given in a Claude Code session on 2026-12-13, on the first review of 8982f10:
  - **"Allow a gist, with a rule".** A principle may state the gist of a rule a topic document owns, beside its link. Whoever changes that rule updates the gist. [Single source of truth](../prose/single-source-of-truth.md#allowed-repetition) lists it as allowed repetition.
  - **"Topic doc wins, raise it".** When a topic document and a principle seem to disagree, follow the topic document's rule for the case it names, and raise the conflict with the owner. The intro says so. This is the reverse of the user-experience principles' rule.
- **What changed on 2026-12-13,** in #386:
  - The intro says the principles are axioms that read on their own, that the documents holding their detailed rules link up to them, and the owner's rule for a disagreement.
  - Where a sentence needed its link to be understood, it gained a gist, under the owner's "Allow a gist, with a rule". Each link stays, and its target owns the rule. The gists say:
    - which layers and libraries implement an effect, naming the folders [Composition roots](composition-roots.md#our-own-layers-and-libraries) names;
    - what a root passes down;
    - what a collaboration test may fake;
    - when code stops living beside its one user;
    - whether a type derived from a library's function is allowed;
    - when a collaboration test earns its cost, with all three conditions and the simple-collaborator exception;
    - what an error's message says, quoting the rule that carries the owner's decision 2 on [#380](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657600344): what to do "only where a person, an agent or the screen acts on the error".
  - _Contained state_ states its immutability rule as a bullet, where it had only a pointer to [Types and schemas](types-and-schemas.md#readonly-by-default). It names that document's exceptions in its own words, so it reads no broader than the rule: a working value declared inside a function, and a type that must stay mutable, with a disable and a reason.
  - [Code layout](code-layout.md), the readonly and values-with-rules sections of [Types and schemas](types-and-schemas.md), and [Error handling](error-handling.md#what-its-message-says)'s message rules now link up to the principles they serve. The other documents the principles link to already did.
- **The session's calls,** which the owner can overrule:
  - a gist beside each link, rather than a copy of the rule or a bare link (later allowed by the owner's "Allow a gist, with a rule");
  - _contained state_'s immutability bullet, since "immutable" was in its name but in none of its bullets;
  - the fixes from the second review of 06fb015, on 2026-12-13: the immutability bullet's exceptions in Types and schemas' words, and the library-type gist's wording;
  - "Serves [_principle_]" as the form of an up-link, as the user-experience documents write it, and a clause in Code layout's intro;
  - no up-link from [Wording](../user-experience/wording.md#messages) to _deep modules_. Its messages rules serve the user-experience principles, and _deep modules_ only defers to them for words on screen.
- **The review round on 8982f10,** on 2026-12-13, asked for by the session's coordinator and run by a reviewer who didn't write the change. It compared each gist with the rule it stands for, and found:
  - **two gists that changed a rule's meaning:**
    - "our own layers, which hold state or do I/O" dropped `src/sync/`'s pure modules and took in hooks and components that do I/O. It now names the folders;
    - principle 5's gist, "what to do only where something acts on it", didn't keep the rule's words, though the pull request said it did. It now quotes them;
  - _contained state_'s bullet read broader than its rule, and seemed to contradict the module-level state every caller is meant to share. It now names the exceptions;
  - the description's and this entry's claim that no rule changed meaning was wrong, for the two gists above;
  - polish: principle 5's link pointed at the section above the message rules, the intro's "the principle each rule serves", a bare pointer for a type derived from a library's function, a "may fake" gist that needed its link, unmarked session's calls here, and an "earns its cost" gist that gave one of three conditions.
- **Every gist was then checked against its rule's current text,** on 2026-12-13.

## Functions, not classes or `this`

- **The owner's reason,** on [#81](https://github.com/DetweilerRyan/split/pull/81#discussion_r4671675741), 2026-11-23: "i'm not a big fan of using stateful OOP when largely pure functional approaches result in simpler and less dynamic and therefore less error prone runtime execution." oxCrap's walks became functions on that pull request; [`oxcrap.meta.md`](../../scripts/oxcrap/oxcrap.meta.md) records what that cost.
- **The owner's decision,** on [#83](https://github.com/DetweilerRyan/split/issues/83#issuecomment-7122175097), 2026-11-24, approved the plan for a small local oxlint JS plugin, with no new dependency, that bans classes, except `Error` subclasses, and `this`, and chose "Convert all but ReceiptStore". oxCrap's `Run` and both screenplay `Actor`s became functions in the same change.
- **Why a local plugin:** none of oxlint's built-in rules bans every class but an `Error` subclass, or every `this`: `max-classes-per-file` set to 0 bans every class but can't exempt an `Error` subclass, and reports the file rather than each class, `oxc/no-this-in-exported-function` covers exported functions only, and oxlint has no `no-restricted-syntax`; and [`eslint-plugin-functional`](https://github.com/eslint-functional/eslint-plugin-functional), which #83 started from, doesn't load under the repository's TypeScript 7 and carries an unfixed high advisory, so the plan the owner approved adds no dependency. On 2026-11-24 the plugin was two short rules, in about 140 lines of one file, and #116 added a third, `functional/no-module-let`, as [the checks below](#checks-that-enforce-the-principles) describe. It's written against oxlint's [JS plugin API](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins.html), which is alpha and was the repository's first use of it. On 2026-12-11, `scripts/lint/functional.real.test.ts` failed if a release of oxlint stopped loading it.
- **What counted as an `Error` subclass on 2026-11-24:** a class whose `extends` is a name ending in `Error`, either alone (`Error`, `RangeError`) or as the last part of a dotted path (`errors.ConfigError`). Anything else, such as `errors[name]` or `mixin(Error)`, was reported, since the rule couldn't tell what it named.
- **`this` is allowed inside a class, and only there,** through `functional/no-this`'s `allowInClasses` option, which #103 turned on in `.oxlintrc.json` on 2026-11-24. The owner chose it on [#103](https://github.com/DetweilerRyan/split/pull/103#issuecomment-7136861369), 2026-11-24, over a block disable for `ReceiptStore`. Since `functional/no-classes` then banned every class but an `Error` subclass and an approved one, a `this` could only read a class allowed to exist. That includes an `Error` subclass, which the first version banned `this` in too, on the stricter reading of the plan the owner approved on #83. On 2026-12-11, oxCrap's `ParseError` and `ConfigError` used none.
  - **What "reads its class" meant on 2026-11-24:** the scope the `this` binds to is a class's method, constructor, accessor, field value or static block. An arrow function binds no `this`, so one inside a method still reads the class. A `function` binds its own, so a `this` under one was reported, as was one in a computed key, a decorator or an `extends` clause, which read the scope around the class.
  - **The option was off by default on 2026-11-24,** so the rule alone still banned every `this`, and the config was where the repository relaxed it.
- **`typeof this` in a type wasn't reported on 2026-11-24,** as in `m(): typeof this` or `y: typeof this.x`. It names a type and reads nothing at run time, so it carries none of the state the rule is about. A review of the first version found it reported.
- **`ReceiptStore` kept its class,** as the owner chose on #83, because it wrapped Yjs's own stateful types, a `Y.Doc` and its `Y.Map`s, for React's `useSyncExternalStore`, which was the plan's reason.
- **Its `this` needed no disable after #103, on 2026-11-24,** since `allowInClasses` allowed it. The first version disabled `functional/no-this` line by line, 57 comments, because [`AGENTS.md`](../../AGENTS.md#definition-of-done) says to disable a rule only on the line it flags. A block disable around the class was the other choice, and needed an exception to that rule. `functional/no-classes` flagged one line, so it was disabled on that line alone.
- **No module boundary for `scripts/lint/`.** On 2026-11-24, the plugin imported only a type from `oxlint`, and oxlint loaded it by path from [`.oxlintrc.json`](../../.oxlintrc.json), so [dependency direction](dependency-direction.md) had nothing to check yet.
- **What it costs:** on 2026-11-24, `oxlint --deny-warnings` over the repository took about 380 ms without the plugin and between about 500 and 580 ms with it, the median of five runs in each of two sessions; all of `npm run lint` stayed between 2 and 2.6 s, within its run-to-run noise.

## Checks that enforce the principles

Asked for on [#116](https://github.com/DetweilerRyan/split/issues/116): the checks that cost little, because tools already installed can run them and little or no code broke them. Each was turned on in [`.oxlintrc.json`](../../.oxlintrc.json) or [`tsconfig.json`](../../tsconfig.json), with a comment naming its principle. Each row describes its check, and counts its hits, as it was turned on: on 2026-11-24, or on the date the row gives.

| Principle       | Check                                                                                                                                                                                                                  | Hits | What was done                                                                                                                                                                       |
| :-------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core and shell  | `no-restricted-globals` in the `src/domain/` override: `navigator`, `window`, `document`, `location`, `localStorage`, `sessionStorage`, `indexedDB`, `fetch`, `setTimeout` and `setInterval`                           |    2 | Both were `localeCurrency` reading `navigator.language`. Its hook then passed the language in                                                                                       |
| Core and shell  | `no-restricted-properties` in the `src/domain/` override: `Temporal.Now` and `Math.random`. It refused `Date.now` until #183 banned `Date` everywhere, on 2026-12-01                                                   |    0 |                                                                                                                                                                                     |
| Contained state | `functional/no-module-let`, a module-level `let` or `var`, everywhere but `src/sync/`                                                                                                                                  |    2 | `scripts/stop-hook.ts` and `scripts/check-browser.mjs`, later `.ts`, each moved their `let` into a function                                                                         |
| Least power     | `no-eval`, `no-new-func`, and `Proxy` in `no-restricted-globals`                                                                                                                                                       |    0 |                                                                                                                                                                                     |
| Honest types    | `no-restricted-globals`, `no-restricted-properties` and `typescript/no-restricted-types`: `Date` everywhere, since #183, on 2026-12-01                                                                                 |   12 | In 9 files, plus tests; each became `Temporal`, a clock passed in, or `performance.now()`                                                                                           |
| Honest types    | `render/no-parse` in `app/`: a parse call in a component's or hook's body, since #183, on 2026-12-01                                                                                                                   |    0 | None on `main` either: `AppBar` and `RestaurantModal` called `parsePurchasedAt` and `parseWebsiteLink`, which the rule doesn't name. On 2026-12-01 the store took over parsing them |
| Least power     | TypeScript's `noFallthroughCasesInSwitch`                                                                                                                                                                              |    0 |                                                                                                                                                                                     |
| Deep modules    | `oxc/no-barrel-file`, with a threshold of 0                                                                                                                                                                            |    0 |                                                                                                                                                                                     |
| Honest types    | TypeScript's `exactOptionalPropertyTypes`                                                                                                                                                                              |    2 | oxCrap's `merge` took layers whose options might be `undefined`, which it already skipped                                                                                           |
| Honest types    | TypeScript's `noImplicitReturns`                                                                                                                                                                                       |    5 | Five `switch`es in oxCrap that fell off the end got a `default` that returns `undefined`                                                                                            |
| Core and shell  | `no-restricted-properties` in the `app/` and `src/` override: #286's browser globals read through `globalThis` or `self`, and in the `src/domain/` override, the domain's, since #292, on 2026-12-09                   |    0 |                                                                                                                                                                                     |
| Least power     | `no-global-assign`, reassigning a read-only global, since #292, on 2026-12-09                                                                                                                                          |    0 | It was already on, as a warning, through oxlint's default `correctness` category, which `--deny-warnings` failed. #292 named it, with its principle                                 |
| Least power     | `no-extend-native`, adding to a built-in's prototype, since #292, on 2026-12-09                                                                                                                                        |    0 |                                                                                                                                                                                     |
| Core and shell  | `no-restricted-globals` in the `app/**` and `src/**` override, since #299, on 2026-12-09: `globalThis`, `self`, `window`, the browser's APIs, `crypto`, `fetch`, timers, `queueMicrotask`, `performance` and `process` |   35 | In 13 files, all listed in the temporary override, which [Hits when #299's rules were turned on](#hits-when-299s-rules-were-turned-on) shows. 8 are `process.env` reads             |
| Core and shell  | `no-restricted-properties` in the same override, since #299, on 2026-12-09: `Temporal.Now`, `Math.random` and `process.env`                                                                                            |   13 | 4 `Temporal.Now`, 1 `Math.random` and 8 `process.env`, in the same files. Each `process.env` read is also one of the 35 above                                                       |
| Core and shell  | The same two lists again in a last `src/domain/` override, its tests and helpers included, since #299, on 2026-12-09                                                                                                   |    0 | The domain's own lists, from #116 and #292, gave way to the copy, which kept the domain's messages                                                                                  |
| Core and shell  | `no-restricted-properties` everywhere: `vi.stubGlobal`, since #299, for #293, on 2026-12-09                                                                                                                            |    0 |                                                                                                                                                                                     |
| Core and shell  | `no-restricted-properties` everywhere: `vi.useFakeTimers`, since #299's second pull request, on 2026-12-09                                                                                                             |    0 | That pull request replaced the last uses, in the toast's, the room's and the exchange rates' tests, with a fake scheduler or a required `now`                                       |
| Core and shell  | `vi/by-name` everywhere: `vi` only under its own name, since #299's second pull request, on 2026-12-09                                                                                                                 |    0 | No test reached `vi` by another name                                                                                                                                                |
| Core and shell  | `no-restricted-properties` everywhere: `vi.stubEnv`, since #300, on 2026-12-09                                                                                                                                         |    0 | #300 replaced the last uses, `mealInfo.test.ts`'s `TZ` stubs, with a time zone passed in                                                                                            |
| Core and shell  | `intl/no-default-locale` and `intl/no-default-time-zone` everywhere but the roots, since #300, on 2026-12-09                                                                                                           |    0 | #300 passed the root's locale and time zone to every format that read the defaults                                                                                                  |

- **On 2026-11-24, `functional/no-module-let` was a rule in the functional plugin,** not a plugin of its own. It's _contained state_'s, as the plugin's other two rules are, so on #116 it joined their file, their test setup and their `jsPlugins` entry. None of oxlint's built-in rules fits: `no-var` bans every `var` and no `let`, and `prefer-const` reports only a `let` that's never reassigned.
  - **What counted as module-level on 2026-11-24:** a `let` in the module's own scope or a namespace's, exported or not, and a `var` that no function or static block holds, since a block doesn't scope a `var`. A `let` in a top-level block, such as a `for` loop's counter, lives only as long as the block. A `declare`d one, or one in a `declare namespace` or `declare global`, names a type and holds nothing.
  - **`src/sync/` was exempt** in an override on 2026-11-24, as #116 asked, because that's where the room's long-lived state lived. Nothing there had a module-level `let` when the rule was turned on.
  - **#116 counted no hits;** its count missed the two under `scripts/`.
- **On 2026-11-24, the `src/domain/` override repeated `Proxy`.** An override's options for a rule replace the root's, so without it `Proxy` would have been allowed in the one folder the globals ban covered.
- **On 2026-11-24, each restricted global and property carried a message** saying what to do instead, as [_deep modules_](code-design-principles.md#5-deep-modules-give-each-module-a-small-interface-over-a-lot-of-behaviour) asks of an error.
- **`oxc/no-barrel-file`'s threshold was 0 on 2026-11-24.** By default it reports an `export *` only when the modules it loads pass 100, which no barrel in this repository would then. At 0 it reports every `export *`.
- **`history` joined the `src/domain/` ban on [#286](https://github.com/DetweilerRyan/split/issues/286), on 2026-12-09,** when the rest of `app/` and `src/` came to refuse it. [React's sidecar](react.meta.md#the-lint-rule) has that rule's reasons.
- **`no-param-reassign` was left off on 2026-11-24,** as #116 decided. It then flagged 8 places in the domain's split that changed working objects the function built itself, which _contained state_ allows, and the rule can't tell those from a caller's value.

### What the checks don't catch

On 2026-12-09, once #299's and #300's pull requests had merged, the checks missed these:

- **A global read through an alias of `globalThis` outside `app/` and `src/`,** such as `const g = globalThis; g.Date`. Since #299, `app/` and `src/` refuse `globalThis`, `self` and `window` themselves, so the alias is refused where it's made.
- **A parameter or local named like a global,** such as a `fetch` parameter. It isn't the global, so the rules rightly pass it, but a reader may take it for one.
- **An obscure bare property of `window`,** such as `innerWidth`, `open` or `name`. The rule lists the globals the code uses or is likely to; review has to catch the rest.
- **A non-root file named `*.root.tsx` under `app/`.** The exemption goes by name, so such a file may name any global. Review has to check a new `.root.tsx` is a container's root.
- **The `Intl` default locale and time zone reached in a way the `intl` rules can't see,** such as a spread argument or options built elsewhere. [intl.meta.md](../../scripts/lint/intl.meta.md#gaps) lists them.
- **A library reading a global inside itself,** such as Liveblocks or y-indexeddb. The rules cover the repository's own code only.
- **A new property written to a global,** such as `globalThis.cache = new Map()`. `no-global-assign` reports only reassigning a read-only global itself, and `no-extend-native` only a built-in's prototype. Review has to catch it.
- **An import-time side effect** outside the polyfill entry. No rule here tells a module's definitions from its effects. Review has to catch it.
- **A named re-export,** such as `export { a } from './a'`, isn't a barrel to `oxc/no-barrel-file`, which counts only `export *`. A module of only named re-exports is a pass-through that review has to catch.
- **A module-level `const` holding a mutable object,** such as a `Map` that functions change, is state too. Since #292, _contained state_ names it, but no rule here can tell which functions change a `const`'s value. Review has to catch it.

## Dependency inversion below a root (#369)

- **_Core and shell_ requires dependency inversion below a composition root,** as the owner decided on [#369](https://github.com/DetweilerRyan/split/issues/369#issuecomment-7626793582) on 2026-12-11. It came from that day's retrospective on how typing by `ReceiptStore` reached `main`. Code that's passed an effect, store or service declares its interface in its own terms, in domain types. It imports no type from the layer that implements it. "No value or type" later replaced that wording, as a bullet below records. Segregation still applies.
- **Until 2026-12-11, the rule required segregation and only described inversion,** and its example wasn't inverted: `Pick<Provider, 'setIdentity'>`, which [#362](https://github.com/DetweilerRyan/split/pull/362) made up anew as `Pick<Mailer, 'send'>` on 2026-12-11. Until 2026-12-11, seven files of the room's view typed props and arguments by `ReceiptStore`. Each used a `Pick` of it, or one of its methods by index. One was `ItemRow`'s `onUpdate: ReceiptStore['updateItem']`. The pattern had spread by copying. Since [#369](https://github.com/DetweilerRyan/split/issues/369), the example is an interface the code declares itself. A "wrong" example shows both forms. [#368](https://github.com/DetweilerRyan/split/issues/368#issuecomment-7626793956)'s item F asks for one beside a rule that records an owner's decision. The owner's #369 comment calls it item D.
- **The retrospective's root causes,** as the owner recorded them on #369:
  1. The rule required segregation but only described inversion, and its example showed a type that isn't inverted.
  2. #159's "true dependency inversion" lost force when it became the rule's wording.
  3. No check can see it. On 2026-12-11, [#370](https://github.com/DetweilerRyan/split/issues/370) was open to add one.
  4. Reviews checked the work against the docs, and the pattern spread by copying.
  5. Indexing the store was easier than naming the domain types. So on 2026-12-11, #369 gave the store's signatures named domain types, `ItemFields` and `RoomMetaFields`. The inverted form names them as easily.
- **It restores the owner's choice on #159:** "go with true inversion without RoomView's defaults so that it is true dependency inversion" ([recorded](https://github.com/DetweilerRyan/split/pull/159#issuecomment-7198387023)). It also restores that a container's store be injected as an interface, as [Where two principles meet](#where-two-principles-meet) says.
- **Sources:**
  - Robert C. Martin, [The Dependency Inversion Principle](https://cs.utexas.edu/~downing/papers/DIP-1996.pdf), _C++ Report_, 1996: "High level modules should not depend upon low level modules. Both should depend upon abstractions", and "High level modules simply should not depend upon low level modules in any way." The paper doesn't say which layer declares the interface; the next source does. Checked 2026-12-11.
  - Mikhail Shilkov, [Dependency Inversion Implies Interfaces Are Owned by High-level Modules](https://mikhail.io/2016/05/dependency-inversion-implies-interfaces-are-owned-by-high-level-modules/), 2016: "Abstractions should be owned by higher-level modules and implemented by lower-level modules."
    - An interface declared beside its implementation "is basically just extracted from it".
    - Then "the domain module now has to reference the infrastructure module just to use the interface".
    - The issue credited him as Ulyanov; the page names him Shilkov. Both checked 2026-12-11.
- **Collaborators keep #159's rule.** The final review of #372 found the scope had dropped them. The owner restored it on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7629311848)):
  - "Principle 1 covers every dependency the code receives."
  - For a collaborator, the code "imports no value or type that implements it, from any module. A collaborator's own type, such as `typeof X`, doesn't count as inverted."
  - "The scope 'our own layers, or a library that does I/O' applies only to effects, stores and services."
- **The vocabulary and platform carve-outs cover "in its own terms" and "domain types" too,** as #372's last review asked on 2026-12-11. Otherwise a `Pick<Clipboard, …>` or a slot typed `ReactNode` would break the rule to write the interface in domain types.
- **Across layers only, unless a test needs the seam.** The owner decided on #372 after its last review, on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7629685823)):
  - Code may use its own layer's types directly, a `Pick` included. The owner's example was `yjsProvider` taking `Pick<ReceiptStore, …>` within `src/sync/`.
  - The collaborator rule from #159 still applies when a collaboration test fakes a peer.
  - Deep modules can have layers of their own: "as a module becomes deeper, it's own internals may become complex enough to warrent it's own internal layering". The rule then applies at those boundaries too.
- **Why across layers only:** dependency inversion is a rule about boundaries. Modules inside one layer change together, and inverting between them adds interfaces with one implementation, which _earned complexity_ argues against.
- **Martin applies it at component boundaries.** In _Clean Architecture_ (2017), chapter 17, "Boundaries: Drawing Lines", the boundary between components "is an application of the Dependency Inversion Principle and the Stable Abstractions Principle". The book wasn't read. On 2026-12-11 the quotation was checked in the [`benatespina/book-notes` repository's notes on the book](https://github.com/benatespina/book-notes/blob/master/clean_architecture.md), which give it under that chapter's conclusion.
- **The deep-modules bullet sits in _core and shell_,** beside the rule it extends. So the fact has one home, not a second in _deep modules_.
- **A pure function within a layer may be inverted when a seam is earned.** The owner decided this on #372 on 2026-12-11 ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631430892)): "a pure function can be inverted so that within a layer there is no static import. this may make sense in some cases but you'll need to follow earned complexity".
  - So principle 1's across-layers bullet imports it directly by default. It's the same seam rule as for collaborators, and links one definition.
  - It doesn't change [Composition roots](composition-roots.md#our-own-layers-and-libraries)' rule that a pure function code below a root needs moves out of our own layers.
- **A collaborator arrives as a parameter only where a seam is earned.** The owner confirmed on 2026-12-11 that code needing no seam calls its collaborator directly ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7631301512)).
- **Principle 1 was split on 2026-12-11,** as the owner decided after #372's eighth review. What a root passes down, our own layers, the strict import rule and adapters moved to [Composition roots](composition-roots.md). Their reasons and sources moved to [its sidecar](composition-roots.meta.md).
- **"No value or type", narrowed and restored, on 2026-12-11.** From 2026-11-26 ([ba4feba](https://github.com/DetweilerRyan/split/commit/ba4feba)), the bullet asked for "importing no value or type that implements it".
  - #372's first version narrowed it to types only. Its reason was that the old wording caught `MOST_PHONES_IN_A_ROOM` and `useReceiptStore`.
  - #372's fourth review found the reason wrong: neither implements anything, so the old wording never caught them.
  - The owner restored "no value or type", as the one definition of "inverted" everywhere, from our own layers ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7628925912)). The testing conventions now link to it rather than define it again.
  - Its scope was later widened and moved. Principle 1 now defines "inverted" in one sentence, and [Composition roots](composition-roots.md) says which layers and libraries it covers for an effect, store or service.
- **A `Pick` or an indexed member is wrong even though it's narrow,** because it names the implementing type. A change to that type's signature then reaches the code through the import. Martin's "in any way" rules that out.
- **The examples are made up,** as [single source of truth](../prose/single-source-of-truth.md#referencing-code) asks, so a "booking" store stands in for the receipt store the owner named. Asked on #372, the owner chose to keep them. The real case, `ReceiptStore['updateItem']`, is recorded as a dated claim, as a bullet above does ([recorded](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7627872671)).

## Globals (#292)

- **Asked for on [#292](https://github.com/DetweilerRyan/split/issues/292),** after web research in a session on 2026-12-09. The owner chose four changes there: each a bullet in its principle, not a seventh principle, and lint for what lint can check.
  - **_Core and shell_: reach anything ambient through an argument or one named module.** It's the principle behind React's browser-API rules, from #286, `src/env.ts` and `src/domain/`'s bans. Their rules stay in [React](react.md#browser-apis) and [types and schemas](types-and-schemas.md#the-environment), which the bullet links to.
  - **_Contained state_: no module-level mutable state outside `src/sync/`,** with request scope on the server, and a comment beside state meant to be shared. It states the rule behind a gap this sidecar recorded under [What the checks don't catch](#what-the-checks-dont-catch), which review still has to catch.
  - **_Least power_: never write to a global or a built-in's prototype,** and import-time side effects only in the polyfill entry.
  - **`globalThis.x` and `self.x`,** linted for the globals #286 bans.
- **Each bullet has a test and a one-clause reason,** as [How the document is written](#how-the-document-is-written) asks.

### Sources

Each was read on 2026-12-09, and quoted only where the page was read.

- **Miško Hevery, Google Testing Blog, 2008.** The [post](https://testing.googleblog.com/2008/08/by-miko-hevery-so-you-join-new-project.html) is titled "Singletons are Pathological Liars", dated 17 August 2008. Its body didn't render, in the issue's research or in this check, and nor did that of "Root Cause of Singletons", of 27 August. So none of Hevery's words are quoted here, and the claim credited to him, that global state hides a function's dependencies, is unverified.
- **Michael Feathers on seams,** as Martin Fowler quotes him in [Legacy Seam](https://martinfowler.com/bliki/LegacySeam.html): "a seam is a place where you can alter behavior in your program without editing in that place". _Core and shell_'s one module or argument is such a seam, in one place.
- **Ambient authority.** [Wikipedia](https://en.wikipedia.org/wiki/Ambient_authority): a program "is said to be using ambient authority if it only needs to specify the names of the involved object(s)". [Deno](https://docs.deno.com/runtime/fundamentals/security/) denies it by default: "Unless you specifically enable it, a program run with Deno has no access to sensitive APIs". _Core and shell_'s "ambient" borrows the term for what any module can reach by name.
- **John Ousterhout on information leakage,** in his [CS 190 lecture on modular design](https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign): "Information leakage: opposite of information hiding". Reading a global named in many modules as a decision leaked into each is this document's reading, not the lecture's.
- **Twelve-Factor on config:** "strict separation of config from code" ([config](https://12factor.net/config)). Next.js's [data security guide](https://nextjs.org/docs/app/guides/data-security) says "only the Data Access Layer should access process.env", in a "Good to know" note.
- **React's purity rules:** "Components and Hooks should never modify values that aren't created locally in render". Its example pushes to a module-level `items` array, and "if items was created outside of the component, it holds on to its previous values and remembers changes" ([Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure)).
- **React's `cache`:** "React will invalidate the cache for all memoized functions for each server request", and "`cache` is for use in Server Components only" ([cache](https://react.dev/reference/react/cache)). So _contained state_ names `cache` for a Server Component, and arguments everywhere else.
- **Next's request scope.** [Its error page](https://nextjs.org/docs/messages/next-dynamic-api-wrong-context) says "A Request-time API was called outside a request scope. (Eg.: Global scope)."
  - **No page of Next's docs says module state is shared across requests.**
  - _Contained state_'s "every request and every user shares a server module's state" rests on two things. One is React's `cache` page, which makes per-request state something `cache` has to provide. The other is how Node loads a module once per process, which is from the session's own knowledge, not a page read.
- **MDN on `globalThis`:** it's used "when writing to it, usually for the purpose of polyfills", and "adding properties to globalThis makes them global variables" ([globalThis](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/globalThis)).
- **MDN on built-in prototypes:** extending them is "one misfeature that used to be prevalent". "Doing monkey patching risks forward compatibility", and "The only good reason for extending a built-in prototype is to backport the features of newer JavaScript engines" ([Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain)). So a polyfill is _least power_'s one exception.
- **Nicholas C. Zakas, [Maintainable JavaScript: Don't modify objects you don't own](https://humanwhocodes.com/blog/2010/03/02/maintainable-javascript-dont-modify-objects-you-down-own/),** 2010: "Don’t override methods, don’t add new methods, don’t remove existing methods."
- **Import-time side effects.**
  - webpack's [tree-shaking guide](https://webpack.js.org/guides/tree-shaking/) defines a side effect as "code that performs a special behavior when imported, other than exposing one or more exports". It adds: "An example of this are polyfills, which affect the global scope and usually do not provide an export."
  - TypeScript's handbook says a [global-modifying module](https://www.typescriptlang.org/docs/handbook/declaration-files/templates/global-modifying-module-d-ts.html) "alters existing values in the global scope when they are imported". It calls the pattern "somewhat dangerous due to the possibility of runtime conflicts".
  - _Least power_'s test, deleting an import nothing uses, is this document's own.
- **ESLint's rules,** which oxlint ports:
  - [`no-global-assign`](https://eslint.org/docs/latest/rules/no-global-assign): "This rule disallows modifications to read-only global variables." Its examples reassign the global itself, such as `Object = null`.
  - [`no-extend-native`](https://eslint.org/docs/latest/rules/no-extend-native): "Disallows directly modifying the prototype of builtin objects." It adds: "You may want to disable this rule when working with polyfills".
  - [`no-restricted-properties`](https://eslint.org/docs/latest/rules/no-restricted-properties): "This rule applies to both properties accessed by dot notation and destructuring."
  - [`no-implicit-globals`](https://eslint.org/docs/latest/rules/no-implicit-globals): "This rule is mostly useful for browser scripts."
- **oxlint's pages:** [`no-global-assign`](https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-global-assign.html) is in its `correctness` category, and "turned on by default". [`no-extend-native`](https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-extend-native.html) is `suspicious`, and [`no-restricted-properties`](https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-restricted-properties.html) is `restriction`. All three were in oxlint 1.93.0, the version installed on 2026-12-09.

### Decisions

These were decided on #292's pull request, and describe the code on 2026-12-09, when it merged.

- **`crypto` is refused in `src/domain/`, as `Math.random` is,** bare or through `globalThis` or `self`. The owner decided it on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7557611084).
  - **It's randomness,** which _core and shell_ asks the shell to pass in.
  - **So `createRoomId` and `createSessionUserId` take a function that makes a UUID,** and still check what it returns. On 2026-12-09, their callers in the shell passed `() => crypto.randomUUID()`.
  - **The owner chose a function over the UUID itself,** in [feedback on #292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7558376800). Creating an id is impure, so the function receives the source of randomness, not its result.
  - **The first wording took the UUID itself,** which kept callers shortest.
  - **The first draft left `crypto` allowed everywhere,** since the issue didn't ask to move the random part out. The owner chose to refuse it.
- **Shell code called `crypto` directly,** as it called timers and `fetch`, since Node and the browser both have it.
- **_Core and shell_ owned that permission for one revision,** as the owner decided on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7558019108). It had moved there out of React's Browser APIs.
- **The owner then removed it,** on [the same pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7559069865), in favour of [#299](https://github.com/DetweilerRyan/split/issues/299), a wider rule on where code may name a global, which became [Only a composition root names a global](#only-a-composition-root-names-a-global-299).
- **`createReceiptRoom` took its UUID maker from the MCP route,** which passed `() => crypto.randomUUID()`, as the owner asked on the same comment.
- **_Least power_'s exceptions are open:** a framework guide in this folder may name another, the owner decided on the same comment. The principle names no framework, so [Next.js's Fast Refresh rule](nextjs.md#fast-refresh) names its own.
- **The globals through `globalThis` and `self`:**
  - **In `app/` and `src/`, the seven #286 bans,** with #286's message and a sentence naming _core and shell_.
  - **In `src/domain/`, every global the domain refuses,** with the domain's message. Its override replaces the rule's options, and the domain refuses timers, `fetch` and `indexedDB` too.
  - **Tests and adapters get only the `Date` bans,** as they get only `Proxy` and `Date` under `no-restricted-globals`.
  - **`window.x` needs no entry,** since `no-restricted-globals` already reports `window`.
- **`no-global-assign` and `no-extend-native` take no message,** only a list of exceptions. So the comment above them in `.oxlintrc.json` named the principle, and oxlint printed its own message and help.
- **`no-global-assign` was already on,** as a warning, through oxlint's `correctness` category, which applies when a config names no categories. `--deny-warnings` made it fail lint. #292 made it an error, named in the config with its principle, so the check is a choice rather than a default.
- **`no-implicit-globals` was left off.** Every file here was a module, where a top-level declaration isn't global.
- **`no-extend-native` needed no exception for the polyfills.** `dialog-closedby-polyfill` and `temporal-polyfill` wrote to built-ins from `node_modules`, which oxlint didn't lint.
- **An entry point a tool runs is exempt from both _least power_ bullets,** from review of #292's pull request. The first wording banned them too.
  - **They're run, not imported:** on 2026-12-09, `next.config.ts` checked the deployed environment, and the script command lines did their work, when they loaded.
  - **Test setup files write globals by design.** On 2026-12-09, `src/polyfills/temporal.setup.ts` deleted the built-in `Temporal`. `scripts/property-soak/property-soak.setup.ts` configured fast-check globally and marked `globalThis` with a symbol. `app/browser-tests.setup.ts` imported the stylesheet.
  - **So "a polyfill is the one exception" didn't hold,** once the property-soak setup counted. The bullet now names both exceptions.
- **The polyfill entry was `instrumentation-client.ts`,** which Next runs in the browser before the app.
  - **On 2026-12-09 it installed `Temporal` and `dialog-closedby-polyfill`,** so the bullet names the file, not "the one polyfill entry that installs `Temporal`", as #292 worded it.
  - **On 2026-12-09, `app/RoomApp.tsx`'s loaders also awaited `Temporal`'s polyfill,** inside a function, not on import.

### Module-level mutable state in `app/` and `src/`

Found at `main`'s 4584e4f on 2026-12-09, outside tests, by searching for module-level declarations, and for each `Map`, `Set` and `let` in a closure. No module-level `let` was there, in `src/sync/` or elsewhere.

| Code                                         | State                                                                                         | Done                                                                                                                                   |
| :------------------------------------------- | :-------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `app/api/_request-limits/rateLimit.ts`       | `hits`, a `Map` of each client's recent requests                                              | A comment beside it said every request the instance serves shares it on purpose                                                        |
| `app/api/_liveblocks/liveblocks.ts`          | `sharedLiveblocksClient`, a closure that kept one Liveblocks client                           | Its comment then said every request shares it on purpose, and that it holds nothing of one                                             |
| `app/r/[room]/_room-view/useRoomProvider.ts` | `loads`, a `Map` of each room's load, for `use()`. Its route loaded it with `ssr: false`      | A comment said the tab shares it on purpose, and that it runs only in the browser                                                      |
| `src/sync/savedIdentity.ts`                  | `listeners`, a `Set` of this tab's subscribers                                                | Nothing: `src/sync/` may hold it                                                                                                       |
| `src/sync/yjsProvider.ts`                    | `providers`, a `Map` of each room's provider, and one Liveblocks client, both on `globalThis` | A named exception, owned by [Next.js's Fast Refresh rule](nextjs.md#fast-refresh). The `Map` was then made on first use, not on import |

- **`sharedLiveblocksClient` went in #299's third pull request, on 2026-12-09.** `keepClientOnFirstUse(readEnv)` replaced it, and each route kept one. The "shared on purpose" note moved to its doc comment.
- **The rest held values nothing changes:** `src/domain/money/currency.ts`'s `ReadonlySet` and `ReadonlyMap`, an `Intl.DateTimeFormat`, objects of functions, schemas and constants.
- **`yjsProvider.ts`'s globals dated from the commit that made the app a React app, 0550444,** with no reason recorded.
  - **The module wrote the providers' `Map` to `globalThis` when it was imported,** and the Liveblocks client only on first use, inside a function.
  - **On `globalThis`, both survive Next's Fast Refresh.** The owner kept them there, as a named exception outside this document, which stays framework-agnostic. [Next.js's sidecar](nextjs.meta.md#fast-refresh) has the decision.
  - **On 2026-12-09, the `Map` was made on first use too,** in `getRoomProvider`, so importing the module wrote nothing.

### What would reopen it

- **oxlint gains a rule that reports a write to any property of a global,** or `no-restricted-syntax`, which could close the gaps above.
- **A second module wants state on `globalThis`** for a reason other than Fast Refresh.

## Only a composition root names a global (#299)

- **Asked for on [#299](https://github.com/DetweilerRyan/split/issues/299),** which the owner raised on #296, in an inline comment on `createReceiptRoom.ts`, and decided on 2026-12-09.
  - **It replaces two rules:** the shell calling platform globals directly, and #291's rule that a component or hook imports a browser API's adapter itself.
  - **_Core and shell_'s ambient-access bullet became the composition-root bullet,** drafted in [the design proposal](https://github.com/DetweilerRyan/split/issues/299#issuecomment-7559604096)'s §8.
- **The owner's eight decisions** on the proposal are [recorded on #299](https://github.com/DetweilerRyan/split/issues/299#issuecomment-7559790431). Where they differ from the proposal, they win.
  1. **Props or hook arguments by default.** A React context serves only a platform capability that a root provides. It must pass through two or more components that don't use it, and has no working default. [React's sidecar](react.meta.md#composition-roots-299) has the reasons.
  2. **Delete the one-line adapters,** and let the root pass the global, or the object it belongs to. Adapters with real logic become factories. This refines the issue's "adapters become factories", since a factory that only passes the global through is a pass-through _deep modules_ removes.
  3. **`src/env.ts` becomes pure parsers** that roots and `next.config.ts` call with `process.env`. [Types and schemas' sidecar](types-and-schemas.meta.md#the-environment) has the reasons.
  4. **Three pull requests:** docs and lint, with a temporary override; the client's migrations; then the server's and `src/env.ts`'s, which delete the override.
  5. **`src/polyfills/` is exempt.** A polyfill's job is the global, and on 2026-12-09 the room's loader, which isn't a root, called one.
  6. **`src/domain/`'s tests stay under the ban,** as #296 decided. So on 2026-12-09 the list appeared twice in `.oxlintrc.json`, with a test that failed when the copies differed.
  7. **#293's `vi.stubGlobal` ban ships in the first pull request,** which closes #293.
  8. **`console` and `AbortSignal.timeout` stay allowed.** The `Intl` defaults were [#300](https://github.com/DetweilerRyan/split/issues/300), [below](#the-default-locale-and-time-zone-300).
- **"No exemptions" in the issue's rule meant timers too:** a hook that schedules work takes a scheduler. Tests, test helpers, setup files and polyfills are exempt from the lint rule. They aren't exempt from the principle's test, whether a test could pass a fake.

### Sources

The design proposal checked each quote on 2026-12-09.

- **Mark Seemann, [Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/), 2011:**
  - "A Composition Root is a (preferably) unique location in an application where modules are composed together."
  - "As close as possible to the application's entry point."
  - "Only applications should have Composition Roots. Libraries and frameworks shouldn't."
  - **So a root is where a program starts.** Next has several entry points, a page, a layout or a route handler each, so on 2026-12-09 the app had several roots, one per entry.
- **Alistair Cockburn, [Hexagonal architecture](https://alistair.cockburn.us/hexagonal-architecture/):** the intent is to "be developed and tested in isolation from its eventual run-time devices and databases", where "a technology-specific adapter converts it into a usable procedure call or message". A global is such a run-time device, and the root plugs it in.
- **#292's sources still hold,** under [Globals (#292)](#sources): Feathers's seams, ambient authority, and Ousterhout's information leakage.

### The lint rule

As #299's pull requests left it on 2026-12-09:

- **`no-restricted-globals` refuses `globalThis`, `self` and `window` themselves.** That catches every read through one: a member, a computed key, destructuring, or an alias. It replaced #292's `no-restricted-properties` entries for each global read through `globalThis` or `self`.
- **The browser's list** is the proposal's: the globals the app's code used, or is likely to. The platform's list is `crypto`, `fetch`, timers, `queueMicrotask`, `performance` and `process`.
- **`no-restricted-properties` refuses `Temporal.Now` and `Math.random`,** which a global the rule allows reaches. It catches `Math['random']` and `const { random } = Math` too.
- **`process.env` has an entry of its own,** though the `process` ban already reports it, so its error says where the environment is read. Each read then reports twice.
- **The exemptions are one override, after the ban:** the roots, tests, test helpers, setup files and `src/polyfills/`. It keeps the top-level `Proxy`, `Date` and `vi.stubGlobal` bans, since an override's options replace the earlier ones.
  - **`next.config.ts` and `instrumentation-client.ts` sit outside `app/` and `src/`,** so the ban never covers them.
  - **The adapters' override is gone.** A temporary override took the files not yet migrated, and #299's third pull request deleted it.
  - **Setup files are listed by path, not by a `*.setup.ts` glob,** from review round 1 of #299's first pull request. A file named like one elsewhere would otherwise be exempt with nothing to show it. Two of the four are covered anyway, by `src/polyfills/**` or by sitting outside `app/` and `src/`, and are listed so all four are named.
- **`src/domain/`'s override comes last,** so its tests and helpers keep the ban. For each rule, the last override that matches a file wins, as the proposal checked on oxlint 1.93.
  - **Its names copy the app's,** and the test compares only names, objects and properties.
  - **Its messages are the domain's own,** "src/domain/ has no effects" and "has no hidden inputs", restored in review round 1. The app's messages offered a prop, a context or `next/navigation`, none of which the domain has.
  - **Not taken: `oxlint.config.ts`,** where one constant could hold the list. The owner chose the JSON copies with a test, in decision 6.
- **`vi.stubGlobal` is refused in every list,** the top level's included, so a test in `scripts/` or `e2e/` is refused too. #293 counted no uses anywhere.
- **`vi.useFakeTimers` joined it in #299's second pull request,** once no test anywhere used it, with a message naming the fake scheduler.
- **`vi/by-name` closes the bans' alias gap,** from the same pull request's first review: `vi` reached under another name. It's on at the top level, and no override sets it ([`vi.meta.md`](../../scripts/lint/vi.meta.md)).
- **The `Date` entries through `globalThis`, `window` and `self` left the app's list,** since the objects themselves are refused. They stay in the top level's and the exemptions' lists.
- **Each message names _core and shell_** and says what to do instead, as _deep modules_ asks of an error.
  - **Only `location` and `history` point to `next/navigation`.** The rest of the app's messages say to take the value "as an argument from the root that builds this code", which a prop also is.
- **On 2026-12-09, [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) checked it** with the real oxlint. It ran each banned form, the allowed ones, and each exempt glob and its look-alikes. It checked `src/domain/`'s ban, and that the two copies matched.

### Hits when #299's rules were turned on

At `main`'s 897b47b, on 2026-12-09, oxlint found 48 problems in 13 files, all outside the roots and tests. The proposal's `git grep` table listed the same modules, plus `savedIdentity.ts`, which named no global itself, and `liveblocks.ts`, whose `AbortSignal.timeout` stays allowed. Each file was in a temporary override until its pull request migrated it.

| File                                         | Names                                       | Migrated by             |
| :------------------------------------------- | :------------------------------------------ | :---------------------- |
| `app/r/[room]/_room-view/clipboard.ts`       | `navigator`                                 | The second pull request |
| `app/r/[room]/_room-view/confirmDialog.ts`   | `window`                                    | The second pull request |
| `app/r/[room]/_room-view/pageHide.ts`        | `document`, `window`                        | The second pull request |
| `app/r/[room]/_room-view/useExchangeRate.ts` | `Temporal.Now`                              | The second pull request |
| `app/r/[room]/_room-view/useSiteOrigin.ts`   | `location`                                  | The second pull request |
| `app/r/[room]/_room-view/useToast.ts`        | `setTimeout`, `clearTimeout`, `performance` | The second pull request |
| `src/services/exchangeRates.ts`              | `fetch`, `indexedDB`, `Temporal.Now`        | The second pull request |
| `src/sync/deviceStorage.ts`                  | `localStorage`, `window`                    | The second pull request |
| `src/sync/liveblocksAuth.ts`                 | `crypto`, `fetch`                           | The second pull request |
| `src/sync/receiptStore.ts`                   | `Temporal.Now`, `Math.random`               | The second pull request |
| `src/sync/yjsProvider.ts`                    | `globalThis`                                | The second pull request |
| `app/api/_request-limits/rateLimit.ts`       | `performance`                               | The third pull request  |
| `src/env.ts`                                 | `process.env`                               | The third pull request  |

- **Nothing else needed changing to pass lint.** No test used `vi.stubGlobal`, and no `src/domain/` file named a newly banned global.

### The client's migration (#299's second pull request)

The second pull request migrated the eleven client files above on 2026-12-09, and took them out of the temporary override. It follows the proposal's §1 to §3 and §5, with the owner's decisions.

- **Deleted, as one-line adapters:** `clipboard.ts`, `confirmDialog.ts`, `useSiteOrigin.ts` and `deviceStorage()`.
  - **The root passed `navigator.clipboard` and `location.origin`.** `useSharing` took the origin as a string, since the root runs only in the browser, so there's no server render without one.
  - **`discardWarning` carried its `confirm`.** No dialog set one yet, so the root passed none.
- **Factories, since each adds logic:** `createPageHide`, `createDeviceStorage`, `createSavedIdentity`, `createScheduler`, `rateSources`, and `liveblocksAuthEndpoint`'s platform argument.
  - **`createSavedIdentity` kept its same-tab listeners in its closure,** so two instances don't hear each other's saves.
  - **The root passed `window` to `createScheduler` and `rateSources`,** which kept `setTimeout` and `fetch` bound to it. A browser refuses either called as another object's method.
- **`PageHideContext` was the one context,** with a `null` default. `usePageHide` threw without a provider, as decision 1 asks.
- **`createItemId(now, random)` took plain values,** an epoch-millisecond time and a number from 0 up to 1. `createRoomId` took a function, since it checks what a UUID source makes. An item id's parts need no check, so the domain function stayed a function of plain data.
- **`getRoomProvider` took a platform:** the cache, the Liveblocks server, the auth callback and the new item ids. The root read `publicEnv.liveblocksBaseUrl` until the third pull request made `src/env.ts` pure.

### The server's migration (#299's third pull request)

The third pull request migrated the last two files on 2026-12-09, and deleted the temporary override with its test. It follows the proposal's §3 and §4, with the owner's decisions 3 and 8.

- **`src/env.ts` became pure parsers,** which the roots call with `process.env`. [Types and schemas' sidecar](types-and-schemas.meta.md#the-environment) has the details.
- **`rateLimit.ts` took the time from its caller.** `isRateLimited` had no defaults, and each guard took a clock, which its route passed as `performance`.
  - **Its store stayed shared on purpose,** with its comment, as _contained state_ asks. So every caller must read the same clock, since the window compares times from other calls.
  - **It used no timer,** so the scheduler's delay check doesn't apply.
- **`keepClientOnFirstUse(readEnv)` was exported,** and each route built its client with a function that called `serverEnv`, as the proposal's §3 says.
  - **Each route named both variables in full,** not the whole `process.env` the proposal passed, so Next inlines the base URL there as in the browser. The owner decided it in review round 1, and [types and schemas' sidecar](types-and-schemas.meta.md#the-environment) has why.
  - **The two routes no longer shared one client.** Vercel gives each route its own function anyway, so only a local server held one client for both.
  - **`liveblocks.ts` kept calling `AbortSignal.timeout`,** as decision 8 allows.
- **`vi.stubEnv` wasn't banned yet.** No test of the server's or `src/env.ts`'s code used it. `mealInfo.test.ts` still set `TZ` with it until [#300](#the-default-locale-and-time-zone-300).

### The default locale and time zone (#300)

[#300](https://github.com/DetweilerRyan/split/issues/300) is the follow-up decision 8 named. An `Intl` format or a `toLocale*` call given no locale or time zone reads the runtime's, though it names no global. What its pull request, #317, did on 2026-12-09:

- **The room's root reads the locale and time zone once,** when the room opens. The locale comes from `Intl.DateTimeFormat().resolvedOptions()`, the one every format there read before, so the app shows the same.
  - **It provided them through `ViewerLocaleContext`,** as it provided `PageHideContext`. Components that format read them with `useViewerLocale()`, which threw without a provider. The owner chose a context in review round 1 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7567804521)); [React's sidecar](react.meta.md) has why.
  - **The time zone is read once per room,** from `Temporal.Now.timeZoneId()`. Before, `ReceiptEditor` called #306's function on each render, so a zone change mid-session showed at once. After #317, it showed when the room was next opened.
  - **Both are brands,** `Locale` and `TimeZone`, which the root parses. [Types and schemas' sidecar](types-and-schemas.meta.md) has why.
  - **The root throws when either doesn't parse,** so the room doesn't open. The owner chose this in review round 2 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7568884270)).
    - **It departs from [error handling](error-handling.md)'s rule to degrade** when the app can work without a service. The app could fall back to a fixed locale and zone.
    - **It's practically unreachable.** The browser's own engine gives both values, and the same engine checks them.
    - **A loud failure beats a silent wrong one.** A fallback zone would show rates' times and dates in a zone that isn't the person's.
- **The server formatted nothing when #300 was decided,** so no server root reads a locale. The room view renders only in the browser, and the routes, the MCP tool and the home page write no money or dates.
- **The domain takes the locale as a required parameter,** not a default. `formatMoney`, `formatRate`, `fieldText`, `decimalSeparator`, `buildExportText` and `formatPurchaseTime` read it from their caller.
- **A purchase time keeps `timeZone: 'UTC'`.** It's a plain date and time with no zone. Its format names `'UTC'` only so it never reads the runtime's default.
- **The checked time of a rate uses the time zone passed in.** It had read the runtime default, unlike `ReceiptEditor`'s other times.
- **`receiptStore.ts` orders tied ids by their UTF-16 code units,** not by any locale's collation. Every peer must order ties alike, so the order can't depend on the machine's language or engine. The owner chose this in review round 1 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7567804521)).
  - **A first version used a fixed `'en'` collation.** It reads no machine, but its order still depends on the engine's collation data.
  - **Tie order changes where code units and the viewer's collation disagree.** Before #300, ties sorted in the viewer's locale. Code units put `B` before `a`, and `é` after `z`. Ids can hold any letter, so viewers whose locale sorted differently, such as Danish or Lithuanian, may see tied items in a new order.
- **Tests and stories pass a fixed locale and time zone,** usually `'en-US'` and `'UTC'`, and some tests a second locale, such as `'de-DE'`. `mealInfo.test.ts` no longer stubs `TZ`.
- **`vi.stubEnv` is banned** in every list, as `vi.stubGlobal` is, and `vi/by-name` covers its aliases. Nothing used it once `mealInfo.test.ts` stopped.
- **Two lint rules report a default,** `intl/no-default-locale` and `intl/no-default-time-zone`. [Their sidecar](../../scripts/lint/intl.meta.md) has the reasons and the gaps.
  - **They also report `navigator.language` and `Temporal.Now`'s zone reads,** everywhere but the roots. The owner chose this in review round 1 on #317 ([recorded](https://github.com/DetweilerRyan/split/pull/317#issuecomment-7567432135)), so tests, helpers, `scripts/` and `e2e/` can't read the machine's either.

### What would reopen it

- **A root grows logic of its own.** On 2026-12-09, only the end-to-end tests ran a root, so a root should only call factories.
- **Prop drilling grows,** so that a service other than a page lifecycle capability passes through two or more components that don't use it.
- **A global the lists miss** starts to be named below a root.

## Mistakable browser globals (#437)

- **Asked for on [#437](https://github.com/DetweilerRyan/split/issues/437),** after a stray `stop();` landed in `sheetRises` (`src/components/ui/Sheet.testing.tsx`) on PR #435, where no local `stop` existed. It called `window.stop()`, which aborts the page's loading. Typecheck and lint passed it, since each name is a real `window` property; only an independent review caught it, on 2026-12-16.
- **`no-restricted-globals`, oxlint's own rule,** as the issue asked. On 2026-12-16, it reported only a reference no declaration in scope binds, so a local, a parameter or an import of the same name passed, and so did `window.stop()`.
- **On 2026-12-16, the list was ESLint's [`confusing-browser-globals`](https://github.com/facebook/create-react-app/tree/main/packages/confusing-browser-globals), less three obsolete names, plus `origin`,** the session's calls on #437.
  - **Left out: `opera`, `defaultStatus` and `defaultstatus`.** They're obsolete: TypeScript's `lib.dom.d.ts` declares none of them, and the HTML standard defines none of them.
  - **Kept: `find`,** though `lib.dom.d.ts` doesn't declare it, after review round 1. `tsconfig.json` includes only `.ts` and `.tsx` files, and `allowJs` without `checkJs` reports no type errors in JavaScript, while oxlint lints `.js`, `.mjs`, `.cjs` and `.jsx`. So only lint would catch a bare `find()` there.
  - **Added: `origin`,** which `lib.dom.d.ts` declares and the ESLint list leaves out. `origin` is a likely name for a local holding a URL's origin, as the room's root names a field.
- **On 2026-12-16, every list set them, the exemptions' included.** An override's options replace the earlier ones, so a list without them would have freed its files. `oxlintrc.real.test.ts` failed when any list left a name out, under any key ending in `no-restricted-globals`, `eslint/no-restricted-globals` included.
  - **In the lists for `app/` and `src/` and for `src/domain/`, six were there already:** `self`, `location`, `history`, `confirm`, `addEventListener` and `removeEventListener`. They kept that list's message.
  - **The messages there said to take the global from the root,** not to write `window.<name>`, since `window` is refused there too, as review round 1 found. The other two lists' messages said to write `window.<name>` if that's meant.
  - **`find`'s message in those two lists said no browser types declare `window.find`,** so it didn't advise writing what `npm run typecheck` refuses, as review round 2 found.
  - **Each message called it "the global stop (window.stop in a browser)",** since `scripts/` and parts of `e2e/` run in Node, where there is no `window`.
- **Hits when it was turned on,** on 2026-12-16 at `main`'s 556c521c: one. `RoomView.root.tsx` read `location.origin` bare, and became `window.location.origin`. The `stop();` from #435 was gone already.
- **On 2026-12-16, the composition-root tests' fixtures read the six through `window`,** such as `window.location`, so they still showed a root may name each global. The every-file-kind test covered the bare names.

### What would reopen it

- **A bare-name slip the list misses,** such as a new global a browser adds whose name reads like a local's.
- **Churn from a listed name,** such as code that keeps writing `window.<name>` only to satisfy the rule where no local could be mistaken for it.

## An error's words (#380)

- **_Deep modules_ said, until #380, that "an error code raises says what went wrong and what to do about it."** The owner's decision 2 on [#380](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657600344), 2026-12-12, narrowed that: "a message names what to do only where a person, an agent or the screen acts on the error."
- **The rule moved to [Error handling](error-handling.md#error-classes-and-messages),** whose sidecar holds the reasons. The principle keeps a pointer, since an interface's errors are part of it.

## No type assertions

- **Lint enforced part of _honest types_ from 2026-11-24,** when [#117](https://github.com/DetweilerRyan/split/issues/117) made `typescript/consistent-type-assertions` report `x as T` outside tests. An assertion claims a type without the parse the principle asks for. [Types and schemas](types-and-schemas.md#checked-not-asserted) owns what to write instead, and [its sidecar](types-and-schemas.meta.md#checked-not-asserted) the decisions.

## Type-aware linting

- **Asked for** on [#120](https://github.com/DetweilerRyan/split/issues/120): `typescript/switch-exhaustiveness-check`, for _least power_'s exhaustive `switch`, needs type information, which oxlint gets only from a type-aware backend, a new dependency.
- **Decided by the owner** in the session on 2026-11-25, [recorded on #120](https://github.com/DetweilerRyan/split/issues/120): "i expect this codebase to expand quite a bit... i'd like to turn on type aware linting and i'd like to use tsrs". The session had recommended leaving exhaustiveness to review, since only one `switch` in `src/` and `app/` was over a union, and `noImplicitReturns` already caught a missing case there. The owner chose for the codebase it expects to become.
- **tsrs, not `oxlint-tsgolint`.** tsrs is oxc's Rust port of TypeScript 7.1's checker; `oxlint-tsgolint` is the Go backend, stable since July 2026. oxlint 1.93.0 picks tsrs whenever it's installed, and has no setting to choose, so on 2026-11-25 only tsrs was installed.
- **The versions are pinned by the two-week rule** in [Choosing and adding dependencies](dependencies.md#after-approval): oxlint `1.93.0`, published 2026-11-09, and tsrs `0.24.0-ts7.1.0-beta`, published 2026-11-10, the newest releases at least two weeks old on 2026-11-25. tsrs's backend needs oxlint 1.92.0 or later and tsrs 0.23.0 or later.
- **tsrs is a beta,** built on TypeScript 7.1's beta, while `tsc` here was 7.0.2 on 2026-11-25. Lint may read a type as 7.1 does; `npm run typecheck` stays the type checker of record.
- **What type-aware mode turned on by itself:** three rules oxlint runs by default once type information is there, which reported 27 warnings on 2026-11-25.
  - `no-base-to-string`, 16: `ReceiptStore` and `storedParticipants` read each text field from the Yjs document, typed `unknown` because any peer can write it, with `String(…)`, which turns an object into `"[object Object]"`. `storedText`, then in `src/utils/schemas/`, read a non-empty string as itself and anything else as the fallback, as _honest types_' "parse input where it enters" asks. The exchange-rate response's `date` was parsed as a string by its schema.
  - `no-misused-spread`, 9, all in property tests, which spread an alphabet of single-code-point characters into what fast-check picks from. Tests are exempt, since the rule guards user text being split, and a test splitting its own alphabet means to.
  - `no-duplicate-type-constituents`, 2: a test typed one parameter as a union of three rules of the same type, now that type.
- **On 2026-11-25, `switch-exhaustiveness-check` kept its default options,** so a `default` didn't count as handling a case: a new case would fall into it unnoticed, which is what the rule is for. It reported 17 `switch`es on 2026-11-25:
  - 16 in oxCrap's property tests, whose `default` stood for the cases left. Each then named them.
  - 1 in `scripts/lint/functional.ts`, which walked up through every kind of node oxlint's AST had, so its `default` was the open rest. It got a disable on its line, with that reason.
- **oxCrap's own `switch`es weren't checked** on 2026-11-25: they switched on `AstNode`'s `type`, a `string`, which isn't a union.
- **The cost,** measured on 2026-11-25: oxlint takes about 0.56 s with type information, and `npm run lint` still finishes in about 2 s.

## The type-aware rules from #132

- **Asked for** on [#132](https://github.com/DetweilerRyan/split/issues/132): with type information on since #120, on 2026-11-25, turn on most of oxlint's other `typescript/` rules, chosen against typescript-eslint's type-checked presets and practitioners' shared configs, which the issue lists.
- **Decided by the owner** in the session on 2026-11-25, [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149201686):
  - **`strict-boolean-expressions`: "Strictest (love)"**, with `allowString`, `allowNumber` and `allowNullableObject` all `false`, over its defaults, which allow a string, a number and a nullable object in a condition;
  - **tests: "All rules, tests too"**, with no test exemption for any of them;
  - **pull requests: "Two, stacked"**. The first had every rule but `prefer-readonly-parameter-types`, which the second added.
- **`type`, not `interface`:** the owner chose "go with type, add it to 132", after the arguments [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149066406). [Types and schemas' sidecar](types-and-schemas.meta.md#type-not-interface) holds the reasons.
- **The hits,** counted on `main` at `11b187c` on 2026-11-25, outside tests and in `*.test.*` files. #132's counts were from #130's branch, and counted `e2e/` and oxCrap's feature contract as tests.

| Principle    | Rules                                                                                                                                                   | Hits     | What was done                                                                                                                                                                                                                                                  |
| :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Honest types | `no-explicit-any` and the five `no-unsafe-*`: `argument`, `assignment`, `call`, `member-access`, `return`                                               | 16 / 16  | Each `any` was parsed: with zod in the app's tests and the Stop hook's test, with a type guard in oxCrap and the Stop hook. `Array(n).fill`, `Object.assign` and `Object.fromEntries` of untyped pairs, which return `any`, became calls that keep their types |
| Honest types | `no-unnecessary-condition`                                                                                                                              | 3 / 0    | Deleted, as dead code                                                                                                                                                                                                                                          |
| Honest types | `prefer-nullish-coalescing`                                                                                                                             | 3 / 0    | None of the three meant `''` to fall through: two became `??`, and the peer's name reads through `storedText`, which says so                                                                                                                                   |
| Honest types | `strict-boolean-expressions`                                                                                                                            | 233 / 31 | Each condition became the comparison it means, keeping `''`, `0` or `NaN` read as missing where the code had                                                                                                                                                   |
| Honest types | `consistent-type-definitions`, set to `"type"`                                                                                                          | 34 / 3   | oxlint's fixer rewrote each `interface` as a `type`. None had an `extends`                                                                                                                                                                                     |
|              | `no-deprecated`                                                                                                                                         | 3 / 0    | React's `FormEvent` became `SubmitEvent`                                                                                                                                                                                                                       |
|              | `no-misused-promises`, `only-throw-error`, `prefer-promise-reject-errors`, `require-await`, `return-await` and `use-unknown-in-catch-callback-variable` | 6 / 6    | `async` came off functions that await nothing, which return a resolved promise where their caller needs one. `RoomView` passed the drawer a function that discards `changeDisplayCurrency`'s promise with `void`                                               |
|              | The other 49 of #132's 53 rules with no hits, such as `no-namespace`, `prefer-optional-chain` and `consistent-type-imports`                             | 0        |                                                                                                                                                                                                                                                                |

- **How a number was read where `|| 0` stood, on 2026-11-25:** `Number(x) || 0` turned `NaN` and minus zero into 0.
  - **A value a peer stored, and text typed into a field,** both read as 0, through one function, `numberOrZero`. #135's first version wrote it twice, one copy per layer, on the grounds that each might change for a different reason. The owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/135#discussion_r4690272811): "it seems like this has been written at least one other time. should it be moved into a shared util?" It knew nothing about receipts or rooms, which is what `src/utils/` holds, as [code layout](code-layout.md) says. A structural duplicate finder, dry4ts 0.2.0, tried on the same code, scored the two copies 0.56, below its default threshold of 0.82, so it didn't report them: in a three-line function, `export` and the parameter's type outweigh the identical body. On 2026-12-01, #183's second and third pull requests replaced it. A stored amount kept its text, and typed text read through `amountFromField` and `rateFromField`, which take a decimal comma.
  - **The seed's amounts,** in `hydrateFromSeed`, were written as they were. `receiptSeedSchema` already refused anything but a finite number, so the fallback was dead.
  - **Items sorted by `order`** still fell back to their ids when a peer's `order` isn't a number.
- **`decodeSeed` lost its check for an empty decompression on 2026-11-25.** lz-string's type says it returns a string, though it gives `null` or `''` for input it can't read. Either failed the parse after it, so the seed was refused as before.
- **`scripts/check-browser.mjs` became `scripts/check-browser.ts` on 2026-11-25,** so `typescript/no-unsafe-*` saw Node's types in it. As `.mjs`, `tsconfig.json` didn't include it, and `process` was an error type.
- **Lint fixtures:** on 2026-11-25, `oxlintrc.real.test.ts` and `scripts/lint/functional.real.test.ts` linted snippets in a throwaway folder with no packages, so the new rules saw their imports and JSX as `any`. The first's snippets then exported without assigning, and the second kept only the functional plugin's problems. No expected problem changed.
- **Disabled on their lines on 2026-11-25,** each with its reason: `no-unsafe-call` on two `push`es in `receiptSeed.test.ts`, where a `@ts-expect-error` checks that the seed's arrays are readonly, which makes `push` an error type; and `only-throw-error` in `scripts/oxcrap/run.test.ts`, which throws a string to check how oxCrap reports a value that isn't an `Error`.
- **oxCrap's mutation score stayed at 99.94 on 2026-11-25.** An explicit comparison gives Stryker a sub-expression to replace with `true`, which truthiness didn't, so the first full run had 10 new survivors. Tests then killed most of them. `label` took the parent node its callers always passed, rather than checking for none. Two were equivalent: a called function outside every function in `calledFunctions`, and `callerOf`'s `fn?.`, since every caller was a recorded function. Each got a Stryker disable on its operand's own line, which a fresh reviewer confirmed, so neither hides the other mutants of its condition.
- **No bug was found.** Every condition kept its behaviour.

## Readonly parameters

- **Asked for** on [#132](https://github.com/DetweilerRyan/split/issues/132), for _contained state_: `typescript/prefer-readonly-parameter-types` checks that each parameter's type is readonly all the way down, through imported types, so a function can't change its caller's value through a parameter.
- **Decided by the owner** in the session on 2026-11-25, [recorded on #132](https://github.com/DetweilerRyan/split/issues/132#issuecomment-7149201686): "#69's options + allow libraries", and "All rules, tests too". So that day it ran with `ignoreInferredTypes` and `treatMethodsAsReadonly`, on tests too, with an `allow` list for library types. **This reverses #69's choice** of the local `readonly/types` rule alone, made when the deep check needed an unapproved dependency; [#120](https://github.com/DetweilerRyan/split/issues/120) had made lint type-aware earlier that day. `readonly/types` stays, as [types and schemas](types-and-schemas.md#readonly-by-default) says.
- **Its hits,** on `main` at `11b187c` on 2026-11-25: 89, 64 outside tests and 25 in them. 184 and 185 with the rule's defaults.
- **The `allow` list,** in [`.oxlintrc.json`](../../.oxlintrc.json), took 52 of them on 2026-11-25. Each entry was a library type a hit passed that the code couldn't make readonly:
  - React's `ReactNode` and `SubmitEvent` (`FormEvent` in the owner's list, until #135 moved the forms off it, since React deprecates it), Yjs's `Doc` and `YMap` (`Y.Map`), and the lib's `Error`, `Request`, `URL` and `StorageEvent`, which the owner named. `URL` came off the list in #183's first pull request, on 2026-12-01, as [types and schemas' sidecar](types-and-schemas.meta.md#readonly-by-default) says;
  - oxlint's plugin types: its node union (declared `Node$1`), the node kinds a local rule visits, and `Rule`, which the owner named. oxc-parser's AST types needed no entry: oxCrap read its nodes through its own readonly `AstNode`;
  - beyond the owner's list, each a library type in the same position: zod's `$brand`, a type-only marker on a branded id, such as `RoomId`, inside a props object; zod's `$ZodIssue`; Playwright's `Page`, inside the end-to-end tests' `Actor`; Vitest's browser `Locator`; and Ajv's `ErrorObject`.
    The owner accepted these five in the session on 2026-11-25, "accept the five", [recorded on #134](https://github.com/DetweilerRyan/split/pull/134#issuecomment-7149485498), over a per-line disable for each.
  - **One of the repository's own types, added on 2026-12-09 by #299's second pull request:** `RoomCache` in `src/sync/yjsProvider.ts`, which `getRoomProvider` filled in place on first use, and which the composition root passed as `globalThis`. The owner chose one `allow` entry over a disable on each of the five functions that take the room's platform, in [that pull request's first review](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7562060298).
  - `allow` matches a type by its declared name, so a union of oxlint's nodes with `| null` matches no entry, since TypeScript drops the union's alias name there. Vitest's `Mock`, an intersection, didn't match either; its test then took the function type it fakes.
- **The other 37, on 2026-11-25:**
  - **oxCrap's `Fn` became readonly,** which cleared 15. Its `complexity` had been mutable because `countRecursion` added to it in place. The walk then built a `Counted`, whose `complexity` alone was mutable, and `parse` returned it as a readonly `Fn`, so the change stayed inside `parse`. `countRecursion` added to each function it found in a cycle, the same functions as before.
  - **Eight were fixed in their types:** `useReceiptStore` took the two members of `ReceiptStore` it read, three property tests read what fast-check generates through a deep-readonly `DeepReadonly<…>`, shared in `src/utils/types/deepReadonly.ts` since the owner's review comment, and three tests' parameters became readonly.
  - **14 were disabled on their line, with a reason:** nine in oxCrap, whose walks added to one list in place (`walk`, `walkTop`, `record`, `callsIn`, `callsInClass`, `callsInMember`, `callsInFunction` and `boundNames`) or added to a function's complexity (`countRecursion`), as `readonly/types`' disables on #69 already said; three in the local lint rules, whose oxlint nodes are unioned with `null`; one in the functional plugin's property test, which passes oxlint's mutable JSON `Options` to `RuleTester`; and `RoomView`, whose `provider` held `ReceiptStore`, the stateful class the owner kept on [#83](https://github.com/DetweilerRyan/split/issues/83). On 2026-11-28, [#169](https://github.com/DetweilerRyan/split/pull/169) removed that one: the container then took its store through an interface of its own, and its slots were render functions, which the rule accepts.
- **No function was found changing a caller's value** beyond those walks, which each changed a list or an `Fn` their own module made.

## What would reopen this

- **A principle an agent follows unprompted.** As models grow more capable, a principle they apply without being told becomes an instruction that only costs attention. Remove it then, and keep the rules its owning documents enforce.
- **A case a principle decides wrongly,** or two principles that pull apart in a way the precedence doesn't settle. Sharpen the principle's test, or add to the precedence, rather than listing the case.
- **A second class the owner wants to keep,** a wish to ban `this` inside an `Error` subclass again, or a class whose `this` should be reported after all.
- **oxlint's JS plugin API changing** in a way that breaks the plugin, or a built-in rule appearing that does the same job, which would replace it.
