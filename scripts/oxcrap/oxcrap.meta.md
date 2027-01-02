# oxCrap: reasons and sources

Why oxCrap, the CRAP script in this folder, its `@crap-allow` comments and the CI step work the way they do, and why [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md) says what it says. Read this only when changing or questioning them. Responding to a finding needs only that document.

Decided by the owner on [#63](https://github.com/DetweilerRyan/split/issues/63), which records the trial, the research and each decision, all approved on 2026-11-22. In feedback on [#64](https://github.com/DetweilerRyan/split/pull/64) the same day, the owner then changed it in three rounds:

- **[`crap-allow` comments](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7083296497)** replaced the baseline file.
- **[`oxc-parser`, our own complexity count, `@crap-allow`, and this folder of modules](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7083803193).**
- **[The script reads a coverage report instead of running the tests](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085342018).**
- **[It checks every function, and reads no git diff](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085953510).**

[The name oxCrap](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085518444) came last; see [the name](#the-name).

## What the research found

Checked 2026-11-22. Most sources are practitioner posts, vendor posts, tool documentation and a few 2026 preprints. None is a rigorous study of CRAP gates on coding agents' output.

- **Gate the functions a change touches.** The most complete CRAP gate built for agents, [smixs/code-quality](https://github.com/smixs/code-quality), uses complexity ≤ 10 and CRAP ≤ 30 on changed functions.
- **More capable models still let complexity pile up.** [SlopCodeBench](https://arxiv.org/html/2603.24755) found "structural erosion", complexity collecting in functions over 10, rising in 77% of runs across 15 agents, including the strongest tested.
- **Coverage is the easiest part to game.** [Thoughtworks](https://www.thoughtworks.com/radar/techniques/mutation-testing) and [SpecBench](https://arxiv.org/html/2605.21384v1) report agents' tests reaching high coverage while catching little. Reported patterns include trivial assertions, skipped tests and splitting functions only to pass a limit ([understandingdata.com](https://understandingdata.com/posts/goodharting-prevention-agent-systems/), [Doug Haber](https://medium.com/@DougHaber/keeping-ai-generated-code-under-control-with-complexity-limits-46d701b4c1e3)).
- **Score with a script, not an LLM,** and fail loudly when a tool is missing rather than pass by never running.
- **Advise inside the agent's loop, block in CI** ([Stop hooks](https://fbakkensen.github.io/ai/devtools/development/2026/03/27/quality-gates-for-coding-agents-how-stop-hooks-make-validation-mandatory.html)).
- **Baseline files keyed by name or path break on renames and moves, and hold no reasons.** That covers [ESLint's bulk suppressions](https://eslint.org/docs/latest/use/suppressions), [oxlint's RFC](https://github.com/oxc-project/oxc/discussions/22198), [detekt](https://detekt.dev/docs/introduction/baseline/), PHPStan and [cargo-crap](https://docs.rs/cargo-crap/0.2.0/src/cargo_crap/delta.rs.html).
- **Inline exceptions with a required reason move with the code.** Examples are `@ts-expect-error <reason>`, `eslint-comments/require-description` and [Biome's suppressions](https://biomejs.dev/analyzer/suppressions).

## Decisions

- **Limits: CRAP 30, complexity 10.** CRAP 30 is crap4j's and cargo-crap's default. The complexity limit catches a well-tested function that is still too complex, since full coverage only brings CRAP down to the complexity.
- **Every function is checked against the limits,** not only those a branch changes.
  - **The owner's words:** "yes, check every function and drop the git diff".
  - **#63 first chose changed functions only,** so that existing debt wouldn't fail pull requests that never touched it. Once every function over the limits had to carry a `@crap-allow` comment, existing debt had a record of its own, and checking every function gave the same result on the code as it stood.
  - **It also catches an untouched function pushed over the limits,** for example by a pull request that deletes or weakens its tests. That's the one case where the two differ.
  - **Dropping the diff dropped git:** `--base`, the merge-base lookup and CI's full-history checkout all went before #64 merged on 2026-11-23.
- **Exceptions are hand-written `@crap-allow` comments directly above the function.** The owner chose them over a baseline file so that exceptions survive renames and moves, and so that the script never writes to source files ("not a big fan of --write-baseline modifying the code").
  - **It's `@crap-allow`, not `crap-allow`,** "following typescripts lead" with `@ts-expect-error`: a directive is a comment that starts with it. A comment that only mentions it is prose.
  - **The format is `// @crap-allow CRAP <score>, complexity <n>. <reason>`.** A longer reason goes in a block comment, which also serves JSX as `{/* … */}`. Continuing a reason over `//` lines was dropped before #64 merged on 2026-11-23: it swallowed lint directives on the lines below into the reason.
  - **A doc-comment tag form (`/** … @crap-allow … */`) was left out,** since there the directive wouldn't start the comment.
- **The comment carries the function's numbers, and every comment is checked against them.** The owner's words: so "the crap script can flag (warn in the hook and error/fail in ci) when the numbers in a crap-allow comment don't match the function anymore."
  - **This is the ratchet #63 approved.** A function that gets worse, or better, no longer matches its comment, and the fix is a visible edit to that comment.
  - **It replaces a merge-base comparison:** with the numbers in the comment, there's nothing to compare against.
- **When #64 merged on 2026-11-23, a comment applied to the function starting on the next line of code.** Lines holding only other comments were skipped. It was an error, not a guess, when two functions that don't contain each other started on that line. [#65 widened the match](#reformatting-checks) later that day.
- **When #64 merged on 2026-11-23, the 15 functions over the limits had comments** saying so ("Debt from before the CRAP check (#63)"). Each was to get a real justification when next worked on; by 2026-12-11, none of these comments remained.
- **When #64 merged on 2026-11-23, coverage came from all three Vitest projects together.** Components and hooks were tested in the `browser` project ([testing conventions](../../docs/engineering/testing/testing-conventions.md#which-project-a-test-belongs-in)), so `unit` coverage alone would have scored every component at 0%. [`real` tests were left out on 2026-11-23](#coverage-never-comes-from-end-to-end-tests).

### The script reads coverage; it doesn't run the tests

- **The owner's words:** "the test suite should write a coverage report to disk and the crap script should take the path to the coverage report as a command argument. the goal should be that the crap script is largely independant of the rest of the app and should not assume where or how to execute this project's unit tests."
- **On 2026-12-11, every `npm test` wrote the report,** as it had since 2026-11-23. [`vitest.config.ts`](../../vitest.config.ts) turned coverage on for every run, writing `coverage/coverage-final.json`.
  - **On 2026-11-22, coverage took the suite from about 4 s to 5 s.**
  - **On 2026-12-11, CI's `Tests` step wrote the report and its `CRAP score` step read it,** so CI ran the suite once instead of twice.
- **When #64 merged on 2026-11-23, the script knew nothing of this project.** It took the report (`--coverage`), the paths to score and an optional place to get help (`--help-url`). It read files and ran nothing: no tests, no git, nothing from npm. It worked on any folder of code, in a git repository or not, skipping `node_modules` and dot-folders. Earlier in #64, [`package.json`](../../package.json)'s `oxcrap` script supplied this repository's values, until [the config file](#the-config-file) took them over.
- **On 2026-11-23, a stale report was refused, not scored.** The script failed when the report was older than any file under the scored paths, tests included. That way a report from before the latest edits couldn't make a function look covered.
  - **A failed test run couldn't leave a stale report behind:** on 2026-11-23, Vitest emptied `coverage/` at the start of a run, and wrote no report when a test failed.
  - **A partial run was the one gap:** a run of some test files wrote a fresh report with only their coverage. That could only lower coverage, so it made false findings, never a false pass.

### Coverage never comes from end-to-end tests

- **The owner set the rule:** "crap testing should never include e2e tests" ([feedback](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7106226667)). It came up on 2026-11-23, when oxCrap was tried on itself: its CLI, tested only by its features, showed 0% coverage. Collecting coverage from the processes the features start was offered, and turned down.
- **Why:**
  - **A run of the whole program executes far more than it checks.** A scenario that asserts one line of output counts every line it passed through as covered. Coverage then overstates how well a function is tested, so its CRAP score comes out lower than it should.
  - **It would let a function pass by being run rather than tested,** instead of by being split up or unit tested. That's the pressure CRAP exists to apply.
- **It was already so:** on 2026-11-23, the app's coverage came from Vitest's projects (`npm test`), and never from `npm run test:e2e`.
- **Where the line falls:** the `unit` and `browser` projects count, property tests included. On 2026-12-11, `browser` held the component and hook tests, and tests of other code that calls a browser API itself. Playwright scenarios against the app, and a deep module's feature contract against its CLI, don't count.
  - **The `motion` project counts too,** from [#406](https://github.com/DetweilerRyan/split/issues/406), on 2026-12-15. Its motion tests had been in `browser` until then, and they are component and hook tests that also time animations, so moving them to a project of their own kept their coverage. `npm test` ran it in the same pass as `unit` and `browser`, so the one report held it.
  - **From [#514](https://github.com/DetweilerRyan/split/issues/514), on 2026-12-22, the `motion` project doesn't count.** The owner took motion tests out of `npm test`, so the report no longer holds them. `npm run oxcrap:app` found nothing without their coverage that day. **Option not taken:** merging a motion run's coverage into the report, which would make a function's score depend on whether a branch ran them.
- **`real` tests don't count either,** the owner decided after first leaving them in (session, 2026-11-23): "i'm not so sure that real tests should be covered by crap", then "yes and make the change now".
  - **Why:** a real test runs real programs and files, and tends to run far more code than it checks, as an end-to-end test does. On 2026-11-23, oxCrap's reformatting check ran every function of its parser on 40 files, but asserted only that layout changed nothing.
  - **The same rule as mutation testing:** on 2026-12-11, [#77](https://github.com/DetweilerRyan/split/issues/77)'s mutation testing used only unit and property tests, so both scores meant "tested" the same way.
  - **What it costs:** `.real.` names a test's size, not its scope, and a narrow real test, such as `prepare-sandbox.real.test.ts` on 2026-11-23, does check closely. Its coverage is lost. That's accepted, since logic worth checking closely belongs in a unit-tested module.
  - **How:** on 2026-11-23, Vitest collected coverage across every project in a run, so `npm test` ran the `real` project in a second pass with coverage off. The app had no real tests then, so no score changed.

### The Stop hook

On 2026-12-11, the project's Claude Code Stop hook ran `npm run oxcrap:app` or `npm run oxcrap:tooling`, for what changed, and passed their findings to Claude. It's the project's own script, not part of oxCrap: it has [a README](../stop-hook/README.md), and its reasons are in [`../stop-hook/README.meta.md`](../stop-hook/README.meta.md). From 2026-12-18 it runs oxCrap itself, on only the files changed since a session's last stop, with the coverage of the tests it ran for them, as [its sidecar](../stop-hook/README.meta.md#it-scores-the-changed-files-with-oxcrap) says.

### Our own complexity count

- **The owner asked for it** once `oxc-parser` was in: "i don't think it really matters if it drifts from ESLint's rules … this way the crap script does not need to have to read the output of oxlint."
- **Drift doesn't matter here.** Complexity has no single official count, and the limits are rules of thumb.
- **Owning the count keeps every comment's numbers stable.** An oxlint update that changed how it counts would have stopped every affected `@crap-allow` comment matching, and failed CI on the upgrade alone.
- **On 2026-11-23, the rules were in [`complexity.ts`](complexity.ts).** It started at 1, then added 1 for each `if`, `?:`, loop, non-default `case`, `catch`, `&&`, `||` and `??`, including `&&=`, `||=` and `??=`.
  - **From #75, merged 2026-11-23, everything that branches counted by default** ([#74](https://github.com/DetweilerRyan/split/issues/74#issuecomment-7108596445)): nested functions' branches towards the outermost function, default values, and each `?.`. Each was a `counting` option.
  - **A JSX condition such as `{open && <Modal />}` counted,** as a branch it is.

### Counting everything that branches

[#74](https://github.com/DetweilerRyan/split/issues/74) changed what counts, as the owner decided ([decisions](https://github.com/DetweilerRyan/split/issues/74#issuecomment-7108596445)). This section describes the code on 2026-11-23, when [#75](https://github.com/DetweilerRyan/split/pull/75) merged, unless a line gives another date.

- **Why nested functions count towards the function around them:** the owner [argued](https://github.com/DetweilerRyan/split/pull/71#discussion_r4668877357) that a `filter` callback is the same logic as a `for` loop with an `if`, which counted. Scored apart, the same logic scored lower for being written as a callback. Before #75, `hydrateFromSeed` scored 1, because its whole body was a `ydoc.transact` callback.
- **Every nested function, not only callbacks,** as SonarSource's Cognitive Complexity does: its [white paper](https://www.sonarsource.com/docs/CognitiveComplexity.pdf) (version 1.7) counts a lambda's contents towards the enclosing method. The owner chose this over callbacks only. A function written inside another is part of it.
- **Coverage rolls up with it,** since CRAP combines the two. Each statement counts towards the outermost function around it.
- **A comment above a nested function fails** and names the function to move it to, rather than being applied to the outer one silently.
- **A higher-order call isn't a branch in itself.** Neither ESLint nor Sonar counts one, and `items.filter(…)` can't be told from any other method call by name.
- **Default values and `?.` count,** as in ESLint's `complexity` rule ([docs](https://eslint.org/docs/latest/rules/complexity)): "`function c(a = {}) { // default parameter -> 2nd path`", and "optional chaining with two optional properties creates two additional branches". #64 had left them out because they inflated the scores of plain data-handling code. The owner chose to count all branching.
- **Each is an option, all on by default.** The owner said "we default to all complexity branching counted". ESLint's `variant` option is a precedent for configurable counting.
- **What it changed here:** 10 `@crap-allow` comments got new numbers, and 4 comments on nested functions moved up into 3 on the functions around them.
  - **The biggest changes:** `hydrateFromSeed` went to complexity 30, `createSnapshot` from 13 to 27, `createProvider` from 12 to 24, and `RoomView` from 10 to 22.
  - **Newly over the limits,** with stand-in comments citing #74: `ParticipantCards` and `useReceiptStore`.
- **Four more options, from precedent** ([feedback](https://github.com/DetweilerRyan/split/pull/75#issuecomment-7109114547)). Asked whether counting rules from before #74 should be options too, the owner said "let's add the new options to this pr. also, elts add the counts that sonar has and we don't".
  - **`switchCases`:** `"once"` counts a whole `switch` once. That's ESLint's `variant: "modified"`, and Sonar's rule that "a switch and all its cases combined incurs a single structural increment".
  - **`logicalOperators`:** `"sequence"` counts each run of the same operator once, as Sonar's "fundamental increment for each sequence of binary logical operators" does. Runs are read in source order, looking through parentheses: `a && b && c` and `(a && b) && c` are one run, `a && b || c` two, and `a || b && c || d` three.
  - **`recursion`:** Sonar counts "each method in a recursion cycle". oxCrap adds 1 to each scored function that calls itself, or calls one that leads back to it. [`recursion.ts`](recursion.ts) finds the cycles.
    - **How it resolved a call, from #87 on 2026-11-24:** as JavaScript does, within the file, as [the README](README.md#how-oxcrap-scores) lists. Calls through other objects, variables or files aren't followed, since that needs type information a parser doesn't have.
    - **The scope rules #87 fixed on 2026-11-24,** found while killing mutants on [#79](https://github.com/DetweilerRyan/split/issues/79). Each changed scores:
      - **A static block opens its own scope,** for its `let`s and `const`s and for its `var`s, which stay in the block as a function's do (ECMA-262's ClassStaticBlockDefinitionEvaluation).
      - **Parameters get a scope of their own,** so a default value or a computed key in a pattern sees the scope around the function, not the body's names. The spec does this only when the parameters hold an expression (FunctionDeclarationInstantiation's `hasParameterExpressions`). oxCrap does it always: without such an expression no code in the parameter list runs, so the split changes no lookup, and the condition would be dead code.
      - **Private names are kept with their `#`,** so `this.#m()` reaches `#m` and never `m`, and `this.m()` never `#m`.
      - **A field hides a method of its name on its own side,** wherever it's written. Fields are defined after methods: an instance field on the instance, in front of the prototype's method, and a static field on the class, over its static method.
      - **Instance and static `this` are kept apart** (found in review of the first #87 commit, which let an instance field hide a static method from the class's `this`). A static method, static field initializer or static block has the class as its `this`, and reaches only static members. An instance method or field initializer has the instance, and reaches only instance members. A computed key or decorator runs where the class is written, with the `this` around it. Giving field initializers and static blocks their class's `this` also fixed [#98](https://github.com/DetweilerRyan/split/issues/98), where they took the `this` around the class.
      - **`new f()` inside `f` is recursion,** as the owner decided (session, 2026-11-24): the constructor runs `f`'s body again. It's followed for any callee, though calling an arrow or method with `new` throws.
      - **A `var` that declares a catch parameter again** gives the parameter its value inside the catch block (Annex B.3.4): there its name is the parameter. The function-level `var` it also declares still gets the value, though at run time it stays `undefined`.
    - **Calling a nested helper of your own isn't recursion,** though under `enclosing` the helper's code counts towards you. A nested callback that calls back into the function around it is recursion under `enclosing`, since its code is that function's. Under `own` it isn't, as the two are scored apart and neither calls the other by name.
    - **A property test checks it on random call graphs,** as the owner suggested ([feedback](https://github.com/DetweilerRyan/split/pull/75#issuecomment-7109824097)): "recursion seems like a good candidate for property tests".
      - **What it generated, on 2026-12-08:** declarations, `const` arrows, or public, private or static class methods, with decoy calls that must never count. The decoys are a binding of the same name, another object's method, `this` inside a nested `function`, `this` in an inner class's static block or field, and stubs of the same name that `this` mustn't reach: in the other privacy, and for a static method, on the instance too. Real calls are plain, through `new`, in a default value past a body `const` of the same name, or in an inner class's static block or field. The hiding bindings include an earlier parameter seen from a default value, a body `var` hoisted out of a block, a static block's `const` and `var`, and a body `const` in a function with a default value. Bindings that mustn't hide a call include a `var` in a nested arrow or function expression, since [#259](https://github.com/DetweilerRyan/split/issues/259). A public or static method may have a field of its name on its own side, before or after it, or a field or method of its name on the other side.
      - **From 2026-11-24, a second property checked a class's own `this`,** with nested functions scored apart, since only then does code in a static block or field initializer count: a class inside a function `w`, with static and instance methods that call each other through `this` and call `w` back, a twin of each method's name on the other side, and static blocks and fields that call the methods.
      - **On 2026-11-24, undoing each fix from #87 and #98 failed it,** apart from the catch parameter's: under `enclosing`, a call to a nested function reaches nothing scored, so which binding it reaches doesn't change a score, and an example test checked it under `own`. So did one members map for both `this`es, a static block given the instance's members, defaults that don't see earlier parameters, and a body without its `var` scope, which earlier versions of the generator let pass. Accessors hiding methods, and a decorator keeping the outer `this`, were checked by example tests.
      - **What it compares with:** a plain search from each function, which shares nothing with the strongly-connected-components pass.
      - **It caught real breaks:** dropping self-calls, letting parameters stop hiding names, and letting a nested function keep the class's `this` each failed it. Each shrank to a one- or two-function case.
      - **On 2026-12-08, #256 cut it to 300 inputs in CI, down from 1,000,** for [#253](https://github.com/DetweilerRyan/split/issues/253). An input takes about 1 ms with coverage, so 1,000 took about 1 s in CI. On one busy runner they timed out at 6.6 s, past Vitest's default 5 s. 300 take about 0.3 s alone, leaving room for a runner six times slower.
        - **Still able to fail:** dropping self-calls failed it within 8 inputs in each of five runs.
        - **Mutation testing shows nothing lost,** for this property, the complexity property and the tables property. Stryker mutated `complexity.ts`, `functions.ts`, `recursion.ts` and `tables.ts` on 2026-12-08, the files the three reach:
          - with the properties at their old 1,000, 1,000 and 500 inputs: 1,064 mutants killed, 12 timed out, none survived;
          - with the example tests alone: 3 survived, killed only by a property;
          - with the properties at 300, 400 and 200 inputs, and without the example tests below: none survived.
        - **On 2026-12-08, example tests were added that kill those 3,** as the owner asked ([instruction](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7522299540)), so none is caught only by a property's input count. With them, the example tests alone killed every mutant:
          - `functions.ts`, counting recursion with `recursion` off: "adds nothing for a function calling itself when recursion isn't counted";
          - `recursion.ts`, `||` to `&&` in `graphOf`, which let a call to nothing scored end the search early: "counts a function calling itself before a call it can't resolve";
          - `tables.ts`, `=== true` to `=== false` in `importedFunctions`: "counts a table of only functions another module exports as a dispatch table".
        - **Depth comes from soaking.** A copy without `numRuns` passed a two-minute soak on 2026-12-08: 298,462 inputs for this property and 392,667 for the class property. With #259's dimensions, this property passed another with 260,474 inputs.
        - **On 2026-12-08, the class property stayed at 300.** It took 0.1 to 0.4 s with coverage in the measured runs.
        - **The owner chose 300** over removing `numRuns`, which would let a soak reach the property at fast-check's default of 100: "Keep 300" ([decision](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7521694346)).
          - **Why:** the first independent review's Stryker run on `recursion.ts`, on 2026-12-08, showed 300 lost nothing against 1,000. The property alone killed 221 mutants at either count, and 218 at 100, losing three ([the recommendation the owner answered](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7522967133)).
    - **The first version matched calls by display name,** across scopes. An independent review found it counted a bare `m()` as calling a class method `m`, and a parameter named `f` as `f` calling itself. It was also slow when many functions shared a name. Resolving by scope, and one strongly-connected-components pass, fixed both.
  - **`switchCases`' `"once"` mode counts a `switch` only if it has a case beyond `default:`,** so it never adds a path `"each"` wouldn't. ESLint's `"modified"` variant counts every `switch`.
  - **`labelledJumps`:** Sonar counts a `break` or `continue` to a label. A plain `break` adds nothing, since the loop it leaves is already counted.
  - **Defaults:** all count, except that a `switch` and a logical run count per case and per operator, as before. That's consistent with counting everything by default.
  - **Not added: `else`, and nesting increments.** Both are on Sonar's list, but they belong to Cognitive Complexity's readability score, not to paths through the code. An `if` already has two outcomes, so counting its `else` too would score every `if`/`else` 2. CRAP's formula is built on cyclomatic complexity.
    - **The owner decided:** "leave them out, open an issue for max-depth" ([decision](https://github.com/DetweilerRyan/split/pull/75#issuecomment-7109938912)).
    - **Why nesting gets its own limit:** research finds models understand deeply nested code worse ([arXiv 2609.37405](https://arxiv.org/abs/2609.37405)). Classical metrics, though, don't predict how models do on whole tasks once code length is controlled ([arXiv 2602.07882](https://arxiv.org/html/2602.07882v2)).
    - **Where it's limited:** nesting is a risk of its own, so from 2026-11-24 [#76](https://github.com/DetweilerRyan/split/issues/76) limited it through oxlint's `max-depth` and `max-nested-callbacks`, as ESLint separates `complexity` from `max-depth`.
  - **Nothing in this repository changed:** on 2026-11-23, `src/` and `app/` had no recursion and no labelled jumps.
- **On 2026-11-23, the fast-check property** checked every combination of the options. Its grammar kept a function's own branches, its default values, its `?.` links and its nested functions' contents apart.

### oxCrap scores itself

This section describes the code on 2026-11-23, when [#81](https://github.com/DetweilerRyan/split/pull/81) merged, unless a line gives another date.

- **The owner's choices ([#70](https://github.com/DetweilerRyan/split/issues/70), session, 2026-11-23):**
  - the config is `scripts/oxcrap/.oxcraprc.json`;
  - it scores oxCrap only, without its tests or `features/`, and other tooling waits for its own issues;
  - "Refactor everything": every function over the limits was refactored rather than allowed, except `adds` (below).
- **`npm run oxcrap` scores the app, then oxCrap, and the definition of done scores the two apart.** On 2027-01-02, its CRAP row ran `npm run oxcrap:app`, and `npm run test:tooling:changed` ran `npm run oxcrap:tooling` after the tooling tests. oxCrap's own score reads the coverage report the tooling's unit tests write. A branch that changes no tooling runs none of them, so a new worktree has no report, and that score fails. CI's two jobs split the score the same way.
  - **Option not taken: one row, `npm run oxcrap`, which leaves out its own score when the branch changes no tooling.** What that command scores would then depend on the branch. Each of oxCrap's commands scores everything its config names, for [the stop hook's reasons](../stop-hook/README.meta.md#it-scores-the-changed-files-with-oxcrap).
  - **Option not taken: the tooling's unit tests for every branch,** which keeps the report fresh and the one row whole. On 2027-01-02 they took 4 s. They would still run for a change to the app, which can't fail one.
  - **Cost:** the definition of done's tooling row fails for a CRAP finding in oxCrap's own code too, not only for a test.
  - **Reopen when:** the tooling tests run for every branch again. [Tooling testing's sidecar](../../docs/engineering/testing/tooling-testing.meta.md#run-only-for-a-change-that-could-affect-them) says why they don't.
- **The tooling Vitest config split in two,** a unit config with coverage and a real config without, so only unit and property tests count, as [Coverage never comes from end-to-end tests](#coverage-never-comes-from-end-to-end-tests) says. The owner chose this over a third config just for Stryker ("add option 3 to #70"), which then points at the unit config.
- **`oxcrap:app` and `oxcrap:tooling`** were added so the Stop hook scores only what changed, and a fresh worktree with one report missing isn't refused.
- **Functions, not stateful classes.** The owner, on [#81](https://github.com/DetweilerRyan/split/pull/81#discussion_r4671675741): "i'm not a big fan of using stateful OOP when largely pure functional approaches result in simpler and less dynamic and therefore less error prone runtime execution."
  - **The call graph** is found by functions that pass an immutable context down (the scopes, the function and what `this` reaches) and return the calls they find, rather than a class pushing and popping stacks. Functions walk a file's tree the same way.
  - **A function is in a cycle when it leads back to itself.** That replaced Tarjan's algorithm, whose index, low-link and stack are the most state of all. Tarjan finds every component in linear time; checking each function's reach costs O(V·(V+E)) for V functions and E calls. On this repository's files that made no measurable difference: the largest file held 43 functions, and a pass over every file went from about 100 ms to about 105 ms. A synthetic file of 2,000 functions in one call chain took about half a second instead of 22 ms. Nothing caps a file's size, so a generated file that big would be slow, though not wrong.
    - **On 2026-12-08, #256 gave the large-file test a 15 s timeout,** for [#253](https://github.com/DetweilerRyan/split/issues/253). Its 2,000 functions took about 1 s in CI, and 5.8 s on one busy runner, past Vitest's default 5 s. The owner chose to give the test a margin, in the session on 2026-12-08 ([recorded on #256](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7521938505)). The margin is a timeout with room, as [#182](https://github.com/DetweilerRyan/split/issues/182) did.
      - **Why 15 s:** it matches the timeout #182 gave the `tooling-real` project, and leaves about 2.5 times the 5.8 s the slow runner took.
      - **Why on the test, not the `tooling-unit` project:** a project timeout would raise every test's limit for one example test. The other tests near the limit on #253's slow run were properties, which got fewer inputs instead. #182 set its timeout on the project because every real test spawns programs and shares the load.
      - **What it stopped catching on 2026-12-08:** a search one power slower. Checking `seen` by copying it to an array makes the search cubic. That took 10.5 s locally, so it failed the old 5 s limit and passes 15 s. The owner accepted losing that guard: "Accept, keep 15 s" ([decision](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7521694346)).
      - **What it still caught on 2026-12-08:** a wrong answer on a long cycle, which the property's five functions can't reach. A search that stopped after 1,000 functions failed it. From then it expected each function by name, since `every` passed on no functions at all.
      - **Not taken: comparing two sizes' times,** as #253 suggested, to assert the search stays quadratic. Each size took the fastest of three tries, measured on 2026-12-08:
        - 125 and 500 functions: quadratic gave 11 to 21 times, and the cubic search 32 to 65, too close to split them safely.
        - 100 and 800 functions, unloaded: quadratic gave 48 to 60 times, and the cubic search 200 to 390.
        - The same under load, 32 busy processes on 16 cores with coverage: quadratic reached 145, and the cubic search fell to 140. So a ratio also fails on a loaded runner, the failure #253 is about.
      - **Not taken: counting the search's steps.** On 2026-12-08, nothing outside `recursive` saw them, and a counter would change oxCrap's code only for a test.
  - **Both walks add what they find to one list they pass down,** as `boundNames` does, rather than joining each child's list. That list is the only state, and it's local to one walk. It keeps each level of the tree to one small stack frame: oxCrap parses a chain of 3,750 nested `a + …`, against 4,199 with the classes and 1,329 when each level joined its children's lists. Nothing in this repository nested a tenth as deep.
  - **`run.ts`'s `Run` class became functions that take the `Host`** on 2026-11-24, when [#83](https://github.com/DetweilerRyan/split/issues/83) banned classes through lint. It had held only the `Host` it was given, which never changes; the owner chose "Convert all but ReceiptStore".
- **The command line's logic moved to `run.ts`,** behind a `Host` of file-system calls, so unit tests reach it. The feature contract still ran the real program, but counted for none of its coverage.
- **A report that isn't a JSON object is refused** as "isn't an istanbul JSON coverage report". Before, `null` crashed with a TypeError. An independent review flagged this as the refactor's one change in behaviour, and it was kept as a fix.

### Lookup tables don't lower a score

- **The owner set the rule** on [#81](https://github.com/DetweilerRyan/split/pull/81#discussion_r4671330070), where a refactor had moved `adds`'s cases into a `Map` of functions: "moving a switch statement (static) into a runtime data structure is never the right solution to reducing cyclomatic complexity. this is a cheat to get around the crap thresholds."
- **It covers lookups and `Set.has` too,** not only switches: the owner's answer on what the guard should count was "Lookups and Set.has" ([feedback](https://github.com/DetweilerRyan/split/pull/81#issuecomment-7112721212)), so a chain of conditions moved into a `Set`, or cases into an object, is the same move.
- **Why:** the paths are still there, chosen by a key instead of a `case`. Counting stops seeing them, so the score drops without the code getting any simpler to test.
- **`adds` was allowed instead, on 2026-11-23.** It was one dispatch over the node types that add paths. The owner chose "Allow it" ([feedback](https://github.com/DetweilerRyan/split/pull/81#issuecomment-7112721212)).
- **On 2026-11-24, [#84](https://github.com/DetweilerRyan/split/pull/84) made oxCrap count the move into a table of functions,** as [Lookup tables count](#lookup-tables-count) says, so review no longer had to catch it alone.
- **On 2026-12-08, [#263](https://github.com/DetweilerRyan/split/issues/263) made a chain moved into a `Set` review's to catch again,** as [A membership test adds 1](#a-membership-test-adds-1) says. The #81 rule itself stands, in _least power_.

### Lookup tables count

This section describes the code on 2026-11-24, when [#84](https://github.com/DetweilerRyan/split/pull/84) merged, unless a line gives another date.

- **What counts was the owner's choice, in [#82](https://github.com/DetweilerRyan/split/issues/82#issuecomment-7114376828).** Asked whether oxCrap could tell "objects/maps that are used to control the flow of logic vs objects/maps/sets that are simply there to hold data", the owner chose "Yes, split them":
  - **a dispatch table,** one with a function among its entries, read with a runtime key, counts one per entry, as a switch does;
  - **a membership test,** `.has`, `.includes` or `in`, counts as an `||` chain does, one less than the table's entries; [#263](#a-membership-test-adds-1) changed this to 1 on 2026-12-08;
  - **a table of plain values** counts nothing.
- **Why the split falls there:** a table controls flow when a read decides which code runs, and holds data when it decides only which value comes back. Every key of a data table goes down the same path, so no entry needs a test of its own. The same mapping written as a switch of `case 'US': return 'USD'` lines would count each case, but there the switch is the poorer way to write it.
- **Why membership counts wherever it's written,** even in `return S.has(x)`: the `x === a || x === b` chain it stood for counted there too. A named predicate, such as `isFunctionType`, pays for it once, as a helper wrapping that chain would. That's how `FUNCTION_TYPES` became `isFunctionType` when this landed. After #263, on 2026-12-08, it still counted wherever it's written, as one decision.
- **Judging by what the entries hold** is sturdier than judging by how a read is used. `const handler = T[k]; handler()` still counts, and so does passing the looked-up function on.
- **The owner's other choices** ([decisions](https://github.com/DetweilerRyan/split/issues/82#issuecomment-7114376828)):
  - "Yes, count it": a call through a computed member, `x[k]()` or `this[name]()`, adds 1. It catches behaviour named indirectly, such as a table of method names.
  - "Follow relative imports": otherwise moving the table into another module would dodge the count. Package imports aren't followed. From 2026-12-15, imports through a `tsconfig.json` alias are followed too, as [below](#imports-through-a-tsconfig-alias-are-followed).
  - "Literal plus top-level adds": a table built empty and filled at the top level still counts. Additions inside a function make it state, not a table, and so does any other change a function makes: setting, bumping or deleting a key, or a method such as `.delete`, `.push` or `.sort`.
- **A table's entries can be functions from another module.** Following imports for tables alone left a dodge, which an independent review found: move the handlers into another file, and `{ a: h1, b: h2 }` looked like data. A module's exports carry the names of its functions as well as its tables, so a named import of one counts as a function.
- **A local of the same name hides the table,** as JavaScript resolves it: a parameter, a `const` or a hoisted `var` called `RULES` isn't the `RULES` table, so a read or a change through it doesn't count. `recursion.ts`'s scopes decide it, as they do for calls.
- **From 2026-11-24, what the top level does to a table counted however it's written** ([#88](https://github.com/DetweilerRyan/split/issues/88), [#99](https://github.com/DetweilerRyan/split/pull/99)): a function declared with `export default function f() {}` names a function as `function f() {}` does, and `export = S.add('b')` or `export default S.add('b')` adds an entry as `S.add('b');` does. Killing `tables.ts`'s surviving mutants on #79 found both missed, and, in [a third item posted later as a comment](https://github.com/DetweilerRyan/split/issues/88#issuecomment-7122471415), that a read with no key, `T.get()`, counted as a dispatch; it reads `undefined`, a key known before it runs, so it's none. The issue thought `export =` might be left, since it's rare in ESM code, but counting it keeps the code to the README's rule that the top level's adds count. Only the add or the declaration itself counts: `export default S.add` with no call, an add inside an exported array, or `export default (function f() {})`, a function expression that binds no `f` in the module, adds nothing. A default export is followed only within its file: a default import isn't, as "What would reopen this" lists.
- **A cast on the table doesn't hide it:** `(T as Record<string, () => void>)[k]` counts as `T[k]`, since that's how TypeScript code usually indexes a literal object with a string key.
- **A dispatch counts under `switchCases`,** so that with `once` it adds 1, as the switch it stands for would. Until #263 a membership test followed `logicalOperators` the same way; from 2026-12-08 it added 1 under either.
- **On 2026-12-08, a property test checked** that a switch moved into a table scores as it did, and that a `Set`, `.includes` or `in` test adds exactly 1 to what the code scores with no table, under every combination of the other counting options. It also varied where the table lives (in the file, imported whole, with its handlers imported under their own names or aliased, or with every entry naming one function the file declares, exports or default-exports, or a default-exported function expression that names none), whether the top level adds its last entry and how (as a statement, with `export =` or with `export default`), look-alike adds beside the table (`export default T.add` with no call, or an add inside an exported array), which must change nothing, casts on the read, static keys and a missing one, which must read as no table, decoy functions, declared or written as top-level arrows or function expressions, that change the table or something else, and locals of the same name, which must make the read count as if the name were no table at all. Undoing any of the four fixes an independent review prompted (imported handlers, casts, tables changed inside a function, shadowing), or any of #88's three (two in the issue, the third in its comment), made it fail, and so did counting any of its look-alikes.
  - **On 2026-12-08, [#259](https://github.com/DetweilerRyan/split/issues/259) added the aliases and the arrow and function-expression decoys,** and the call-graph property's nested `var`s. A review of #256 found three changes to oxCrap that every test passed. Each then failed an example test and its property:
    - **`isFunctionType` → `FunctionDeclaration` in `mutatedInFunctions`** failed this property in 20 of 20 runs at 200 inputs.
    - **The same in `recursion.ts`'s `declareVars`** failed the call-graph property in 20 of 20 runs at 300.
    - **Imported names in place of local ones in `importedFunctions`** failed this property in 30 of 30 runs. Only an aliased import of a dispatch table with a runtime key reaches it. With aliasing on every placement it failed in 10 of 20. Giving imported handlers their own branch of the placements raised that to 16 of 20, and drawing only dispatch tables in that branch to 30 of 30. Membership tests fell from 60% of cases to 40%.
  - **On 2026-12-08, #256 cut it to 200 inputs, down from 500,** for [#253](https://github.com/DetweilerRyan/split/issues/253). On that issue's slow CI run, 500 took 4.5 s, near Vitest's default 5 s. With coverage, alone, 500 took 0.71 to 0.80 s on 2026-12-08, and 200 take 0.26 to 0.29 s.
    - **The owner chose to lower it in #256,** with mutation testing showing nothing is lost ([decision](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7522283444)). The [call-graph property's entry](#counting-everything-that-branches) gives the mutation runs, which covered this property's files too.
    - **Depth comes from soaking.** A copy without `numRuns`, outside the worktree, passed a two-minute soak on 2026-12-08 with 188,687 inputs. With #259's dimensions, it passed another with 124,710.
- **When it landed on 2026-11-24,** the app's code had no dispatch tables and no membership tests on a table, only data tables such as `REGION_CURRENCIES` and `COMMON_CURRENCIES`, so no app score changed. In oxCrap:
  - `adds` rose from 25 to 34, through its `BRANCHES` and `LOGICAL_ASSIGNMENTS` lookups, and its allow was updated;
  - `complexity` and `walk` went over through `FUNCTION_TYPES.has`, which became the `isFunctionType` predicate;
  - `walk` split its per-node recording into `record`.

### Imports through a tsconfig alias are followed

- **Why:** the owner chose "Follow relative imports" on [#82](https://github.com/DetweilerRyan/split/issues/82#issuecomment-7114376828), so moving a table or its handlers into another module can't dodge the count, as [lookup tables count](#lookup-tables-count) says. On 2026-12-15, [#411](https://github.com/DetweilerRyan/split/pull/411) made `@/` the form of every import between `src/`'s folders, by the owner's decision on #134, quoted on [#138](https://github.com/DetweilerRyan/split/issues/138). An independent review of #411 found oxCrap followed only imports starting with `.`, so the dodge was open again across `src/`. No score changed that day.
- **It reads `tsconfig.json`'s `paths`,** rather than a mapping of its own, from the nearest `tsconfig.json` at or above the folder oxCrap scores, as TypeScript finds one. Until a review of #411 on 2026-12-15, it read only the one in that folder, so a run from a subfolder found none without a word. That keeps one owner for the alias. `scripts/check-entry-imports/parse.ts` maps `@/` to `src/` itself, but oxCrap imports nothing from outside its folder ([below](#nothing-imported-from-outside-the-folder)), so it couldn't share that.
  - **It reads what TypeScript 7 does for `paths`:** a `*` in a key, targets read from the tsconfig.json's folder and tried in order, the longest prefix winning, a key without a `*` matching only itself.
  - **Not `baseUrl`,** from 2026-12-15. The repository's TypeScript, 7.0.2, refuses `baseUrl` (TS5102) and a target that isn't relative (TS5090), as a review of #411 found. Reading `baseUrl` had been in the first version, on the same day; it was dropped with its tests rather than kept for an older TypeScript.
  - **Not `extends`.** On 2026-12-15, the repository's tsconfig.json had none. A project whose `paths` come from a base config would need it.
  - **A tsconfig.json it can't parse fails the run,** rather than leave its aliases unfollowed without a word.
  - **When oxCrap scores itself,** from `scripts/oxcrap/`, it finds the repository's tsconfig.json above it. Its code imports through no alias, so nothing changes.
- **Which imports to follow moved from `tables.ts` to `run.ts`.** `tables.ts` lists every named import, and `resolveImport` names a file only for a relative path or an alias, never for a package, even when a file beside the importer has the package's name. Three example tests in `tables.test.ts` that expected a package import left out of the list changed to expect it listed, and `run.test.ts` gained their cases for `resolveImport`.
- **Tests, on 2026-12-15:**
  - `aliases.test.ts` checks each rule above.
  - `aliases.property.test.ts` checks that an aliased import names the file the relative import of the same module names. It varies the alias's prefix and folder, its target written with `./` or without, the module's depth, an index file, the ending written, and decoys: a shorter alias and a key without a `*` that's the specifier less its last character. Breaking the longest-prefix rule or exact matching made it fail. With `baseUrl` as a dimension, it passed a two-minute soak with 3,887,723 inputs, and with it swapped for the target's `./`, another with 5,644,515.
  - **The lookup-table property** gained a dimension: the other module is named by `./other.ts`, `@/other` or `~/lib/other`. Putting back `tables.ts`'s filter on relative paths made it, and an example test, fail. With its `numRuns` taken out, it passed a two-minute soak with 76,450 inputs.
  - **A feature scenario** in `scoring.feature` scores a table imported through `@/`.
- **Mutation testing,** on 2026-12-15:
  - **The changed lines' first run** left two survivors, each an empty alias list that a mutant filled with a string, which matches nothing: `aliasesIn`'s return with no tsconfig.json, and `resolveImport`'s default. `aliasesIn` now parses `{}` when there's no file, and `resolveImport` takes its aliases with no default.
  - **The second run** scored 100: 1,989 killed, 14 timed out, none survived.
  - **`aliases.ts`'s example tests** kill every mutant its property kills.
  - **After the nearest-tsconfig search and dropping `baseUrl`,** a third run scored 100: 1,989 killed, 15 timed out, one of them the search recursing forever with its stop removed, none survived.

### A membership test adds 1

- **The owner chose option (a) on [#263](https://github.com/DetweilerRyan/split/issues/263),** in a Claude Code session on 2026-12-08 ([decision](https://github.com/DetweilerRyan/split/issues/263#issuecomment-7526314809)): "A membership test adds 1 whatever the table's size; dispatch tables still count per entry." It replaces #82's rule that a membership test counts one less than the table's entries.
- **The case was `isValidCurrency` on [#257](https://github.com/DetweilerRyan/split/pull/257), on 2026-12-08.** One `.includes` against a generated list of 307 currency codes scored complexity 309 in a function three conditions long. Its `@crap-allow` would have changed with every list update. The owner, on #257: "i'd argue that line 76 isn't branching logic and should therefore not contribute to a complexity score anyway (maybe we should file this as an issue)" ([comment](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7525169022)).
- **Why 1:** cyclomatic complexity counts decisions in the control-flow graph, not values ([McCabe 1976](https://doi.org/10.1109/TSE.1976.233837)). A membership test has two outcomes, in or out, so it is one decision. NIST's guide to McCabe's method, [SP 500-235](https://www.mccabe.com/pdf/mccabe-nist235r.pdf) §4, models several case labels leading to one statement as "a single decision outcome edge", adding one. The issue records the other sources it checked, ESLint's `complexity` and Sonar's Cognitive Complexity among them.
- **Whatever the table's size includes none and one entry.** Under #82 a table of one entry added 0, as `x === a` alone does. From #263 on 2026-12-08 it added 1, as the owner's "whatever the table's size" says. That also keeps a score from changing with a table's entries: with 0 for one entry or none, growing a table from 1 entry to 2 would raise the score.
- **From 2026-12-08, `logicalOperators` no longer changed a membership test.** Under `sequence` it already added 1 for two entries or more; under `each` it then added 1 as well, so the option had nothing left to change there. `switchCases` still decided how a dispatch counts.
- **What it costs:** from 2026-12-08, moving an N-way `===` chain into a `Set` dropped its score from N − 1 to 1. [_Least power_](../../docs/engineering/code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job) still rules that move out, and review has to catch it, as before #82.
- **Options not taken,** each argued in the issue:
  - **Adding 0, as ESLint does:** it hides the in-or-out decision, which still needs two tests.
  - **(b) Counting per entry only when the table holds rules, not data:** syntax can't tell `['add', 'remove']` from `['USD', 'EUR']`, and size, a generated-file header or a JSON source are easy proxies to game.
  - **(c) Counting only tables in the same file:** it reverses #82's "Follow relative imports", and fixes this case only by accident.
  - **(d) Keeping the rule and allowing such functions:** the allow's numbers churn with every list update, and a list moved to JSON would stop counting anyway.
- **When it landed on 2026-12-08,** no app function's score changed: `isValidCurrency` read its list from JSON since #257, which oxCrap doesn't follow, and scored 3 either way. In oxCrap, `adds` fell from 32 to 25, since its `BRANCHES` and `LOGICAL_ASSIGNMENTS` lookups then added 1 each, and its allow was updated. No other allow changed.

### The name

- **The owner renamed it from `crap` to oxCrap** "so that it's more in line with the oxc family of tools. maybe we'd open source it some day."
- **"oxCrap" is the name in prose; files and commands are `oxcrap`:** on 2026-11-23, the folder `scripts/oxcrap/`, its entry point `oxcrap.ts`, and `npm run oxcrap`.
  - The oxc tools are all lowercase: `oxlint`, `oxfmt`, `oxc-parser`.
  - npm refuses a package name with capitals, so a published package would have to be `oxcrap` anyway.
- **The metric kept its name, on 2026-11-23:**
  - the `@crap-allow` directive;
  - the `CRAP score` CI step;
  - the "CRAP findings" messages;
  - [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md).

  They name the metric, not the tool, as `@ts-expect-error` names the language rather than `tsc`. Renaming the directive would also have meant rewriting every comment in `src/`.

- **Before publishing it,** weigh that an `ox` prefix can read as part of the official oxc project. Ask its maintainers, or say in the README that it's unofficial.

### The README

- **The owner asked for it:** "we should put a README.md file in the oxcrap folder. it should introduce the concept of crap and detail usage for the oxcrap cli tool."
- **[`README.md`](README.md) is the tool's documentation, and owns it.** On 2026-12-11 it covered:
  - what CRAP measures;
  - how oxCrap scores;
  - the command line, its options and output;
  - the `@crap-allow` rules.
- **On 2026-11-23, the `@crap-allow` rules moved there from [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md), and the usage from `oxcrap.ts`'s header,** so each is written once ([single source of truth](../../docs/prose/single-source-of-truth.md)). The procedure kept what's particular to this repository: where findings come from, how to respond, when to allow a function, and replacing the stand-in reasons.
- **On 2026-12-11, the README linked to the counting rules** in `complexity.ts` rather than restating them, since the code owns them. It did list the config's options and defaults, for people to read; `config.ts` owned the defaults, `config.test.ts` checked the schema, and [`README.real.test.ts`](README.real.test.ts) checked the README against `config.ts`.
- **On 2026-11-23, its output example was real output,** from a run on a small throwaway project.
- **On 2026-11-23, it was written to stand alone,** with only a short "In this repository" section at the end, so it could serve as the README of a published package.

### The config file

This section describes the code on 2026-11-23, when [#64](https://github.com/DetweilerRyan/split/pull/64) merged, unless a line gives another date.

- **The owner asked for it:** "the crap tool should take a config file as input. it can assume a default name and location while also accepting a config file path as an arg. the config file can include the threshold limits as well as path globs for which files to check against and anything else that you think may be useful. the config file format should follow oxc family precedents." ([feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7086228840))
- **It follows oxlint and oxfmt,** checked in their 1.91.0 and 0.76.0 releases:
  - **the name:** `.oxcraprc.json` or `.oxcraprc.jsonc`, looked up in the current directory, like `.oxlintrc.json` and `.oxfmtrc.json`;
  - **the flag:** `-c, --config <path>`;
  - **the format:** JSON with comments and trailing commas;
  - **the schema:** a `configuration_schema.json` beside the code, for a `$schema` key;
  - **the names:** camelCase keys. `ignorePatterns` is the name both tools use, and `files` is what oxlint's overrides call their globs.
- **The options are what a run needs to differ between projects:** `files`, `ignorePatterns`, `limits`, `coverage` and `helpUrl`. With `coverage` and `helpUrl` in the config, `npm run oxcrap` needs no arguments.
- **The command line overrides the config,** option by option, and paths given on it replace `files`, so one-off runs need no second config.
- **A config covers its own folder,** as oxlint's does, and oxCrap refuses a `files` glob reaching outside it. One reason found while building it: the default `**/.*/**` pattern, meant for dot-folders, also matches `..`.
- **Unknown options and wrong types are errors,** not warnings, and so are `files` that match nothing: a typo shouldn't quietly fall back to a default and pass.
- **JSONC is read with [`jsonc-parser`](https://www.npmjs.com/package/jsonc-parser), and checked against the schema with [`ajv`](https://ajv.js.org/).**
  - **The owner's words:** "let's go with jsonc-parser, i don't trust a nieve aprroach to stripping comments out of a jsonc file. make sure that config.ts also validates the config file using the schema file you wrote too", then "go with ajv" ([feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7086491294)).
  - **`configuration_schema.json` came to own which options there are and what each may hold.** `config.ts` kept only the defaults and how they combine with the command line, so the schema an editor uses and the rules oxCrap enforces can't drift apart.
  - **`jsonc-parser` is Microsoft's,** the parser VS Code uses: 3.3.1, MIT, no dependencies of its own.
  - **`ajv` won a comparison made 2026-11-22.** It's the standard validator (8.20.0, MIT, 4 small dependencies, by far the most used), it supports the schema's draft-07, and its errors name the exact option. The others:
    - `@cfworker/json-schema` has no dependencies but a single maintainer;
    - `@exodus/schemasafe` showed little recent activity, and its errors are off by default;
    - `@hyperjump/json-schema` has 7 dependencies and the least use.

    Bowtie's compliance report couldn't be read without a browser.

  - **A `"__proto__"` key is refused before validation.** `jsonc-parser` assigns it, which sets the object's prototype, so the schema would never see it, and it would be quietly ignored.
- **Files are found with Node's `fs.globSync`.**
  - **The owner chose it** ("use fs.globSync", [feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7086720954)), after asking "i thought node had a glob package".
  - **It's been stable since Node 22.17,** below the README's 22.18 minimum. Its `exclude` has taken glob patterns since 22.14.
  - **An excluded folder isn't searched.** With `**/node_modules/**` excluded, a search of this repository fell from 131 ms over 4,980 files to 3 ms.
  - **It replaced a hand-written `glob.ts`.** An earlier version of this note said wrongly that Node's glob wasn't stable in Node 22, without checking which 22 release.
  - **`exclude` is a function asking `ignore` about each folder,** so a folder `ignorePatterns` matches isn't searched, while ignored files, such as tests, are left out of scoring but still count against the coverage report.
  - **On 2026-11-24, `files.ts` was given `fs.globSync`, and `oxcrap.ts` read the `.gitignore`,** so the pruning, the split between the `.gitignore` and `ignorePatterns`, and `matched` against `scored` have unit tests over files in memory. The owner chose it on [#79](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7118031362): "Unit-test files.ts, exclude oxcrap.ts". Passing the real `globSync` in, rather than matching a listing by hand, keeps the glob semantics Node's. Those have quirks a hand-written match could miss: `**` skips dotfiles, except that `**/.*` searches a dot folder it matched, so it finds `.next/cache/.tsbuildinfo`; a symlink is neither a file nor searched; and a folder a pattern names outright isn't always offered to `exclude`.
  - **A single file named on the command line is passed through as it is,** not as a pattern. A folder whose name has glob characters is refused, because Node's glob has no escape that works on every platform.
- **The limits moved from constants in `check.ts` into the config,** with 30 and 10 as defaults in `config.ts`. This repository's [`.oxcraprc.json`](../../.oxcraprc.json) sets them explicitly, so a change to them shows up as a change to that file.

### gitignore-style `ignorePatterns`

This section describes the code on 2026-11-23, when [#64](https://github.com/DetweilerRyan/split/pull/64) merged, unless a line gives another date.

- **The owner approved the [`ignore`](https://www.npmjs.com/package/ignore) package** ("yes, add the ignore package", [feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7086816626)), so `ignorePatterns` match as oxlint's do. oxlint's schema says its patterns "use gitignore-style matching, rooted at the directory containing the configuration file".
- **`ignore` 7.0.14** is MIT, with no dependencies of its own, and is what ESLint and Prettier use for gitignore matching.
- **The defaults became `node_modules/`, `.*/`, `*.test.*` and `*.spec.*`,** which match at any depth, as in a `.gitignore`.
- **`files` stay globs, as Node's `fs.globSync` takes them.** oxlint's overrides make the same split: their `files` are globs.

### Reading the `.gitignore`

This section describes the code on 2026-11-23, when [#64](https://github.com/DetweilerRyan/split/pull/64) merged, unless a line gives another date.

- **The owner asked for it** ("yes, read the .gitignore too", [feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7086963677)) after a test of oxlint 1.91.0 in a throwaway folder:
  - **with no `.gitignore`,** it linted `node_modules/`, a nested `node_modules/` and a dot-folder;
  - **with a `.gitignore` of `node_modules/`,** even outside a git repository, it skipped both `node_modules` folders;
  - **in a git repository with no `.gitignore`,** it linted everything again;
  - **with `ignorePatterns`,** it skipped what they listed.

  So oxlint's own skipping comes from `.gitignore` files and its config, with no built-in list.

- **oxCrap reads the `.gitignore` in the config's folder,** or the current folder without a config, with the same `ignore` package as `ignorePatterns`. It keeps its stricter defaults too: `node_modules/` and dot-folders are skipped even without a `.gitignore`, since scoring them is never wanted.
- **What a `.gitignore` lists is left out of the stale-report check as well as scoring.** Only `ignorePatterns` files, such as tests, still count. Otherwise a gitignored build output written after the tests ran, such as `*.gen.js`, would make a fresh report look stale. A folder either lists isn't searched at all.

### `helpUrl`

This section describes the code on 2026-11-23, when [#64](https://github.com/DetweilerRyan/split/pull/64) merged, unless a line gives another date.

- **It started as `guide`,** an option I added for a document to point to from the findings. The owner found it "kinda smelly" and asked for precedent, then said: "rename it to helpUrl and follow commitlint's precedent. consider also making sure that the file exsits when oxcrap runs" ([feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7087217244)).
- **The precedent is [commitlint's `helpUrl`](https://commitlint.js.org/reference/configuration),** "a custom URL to show upon failure". It prints a "Get help:" line under the errors, and none when no `helpUrl` is set. oxCrap does the same: `Get help: <url>` under findings, nothing otherwise. dependency-cruiser's per-rule `comment` and linters' per-rule docs links are related, but set by rule rather than once per project.
- **A URL is printed as it is,** and not checked, since that would need the network.
- **A path is checked on every run,** findings or not, and refused if the file is missing, so a moved or misspelled document can't go unnoticed. It's read from the config's folder (or from the current directory with `--help-url`), like the other paths, and printed from the current directory, so it points to the right file wherever oxCrap runs. `guide` had been printed as written, the only path option that wasn't resolved.
- **On 2026-12-11, this repository's `.oxcraprc.json` pointed it at `docs/engineering/testing/crap-testing-practices.md`,** a path, so it was checked to exist.

### `--verbose`

This section describes the code on 2026-11-30, when [#197](https://github.com/DetweilerRyan/split/pull/197) merged, unless a line gives another date.

- **It came from [#173](https://github.com/DetweilerRyan/split/issues/173).** On #169, checking that new code was scored meant reading the coverage report by hand: a composition root at 0% unit coverage and an uncovered callback both passed, under the limits, so neither showed in the output.
- **The list is by file, in source order,** not worst first, since its purpose is to check that a given function was scored. Findings still print last, as before.
- **One line per function,** in the words findings already use (`name: CRAP n, complexity n, coverage n%`), so it's easy to grep and reads the same as a finding. On 2026-12-01, [#198](https://github.com/DetweilerRyan/split/issues/198) gave both the form in [the line format](#the-line-format).
- **No `-v` short form,** though the issue asked for one if it fit. Node, npm and ESLint read `-v` as `--version` ([Node](https://nodejs.org/api/cli.html), [npm](https://docs.npmjs.com/cli/v10/using-npm/config), [ESLint](https://eslint.org/docs/latest/use/command-line-interface)), and [clig.dev](https://clig.dev/) warns that `-v` "can often mean either verbose or version". Tools that do take `-v` for verbose, such as ruff, pair it with `-V` for version. oxCrap refuses `-v` as an unknown option rather than guess.
- **File order matches some tools and not others:** [gocyclo](https://github.com/fzipp/gocyclo) and crap4j list worst first, while [cargo-crap](https://docs.rs/crate/cargo-crap/0.4.1/source/README.md) offers `--sort file` as the order that stays stable across runs, and [radon](https://radon.readthedocs.io/en/latest/commandline.html) lets you choose. A `--sort` option is the addition to make if worst first is ever wanted.
- **A flag, not a config option,** follows [clig.dev](https://clig.dev/): settings that vary per run are flags, and settings stable across a project go in its config file.
- **It goes to standard output,** before `No CRAP findings.`, as [clig.dev](https://clig.dev/) puts a command's primary output. Findings stayed on standard error until [#199](https://github.com/DetweilerRyan/split/issues/199) moved them on 2026-12-01; see [standard output and standard error](#standard-output-and-standard-error). `--verbose` changes only what's printed, never the exit status.
- **Its scenarios check the whole output** with `sees exactly:`, which compares standard output followed by standard error, so they pin the order of the list and the findings as well as each line. The other scenarios then still checked for a part of the output with `sees:`. The owner chose this, from options that included recording each stream apart ([feedback](https://github.com/DetweilerRyan/split/pull/197#issuecomment-7294366203)).
- **The `- ` before each line, and findings on standard error, stayed as they were.** The research for this flag found the `file:line: message` form compilers use, and linters printing findings on standard output. The owner kept both for this change and filed them as [#198](https://github.com/DetweilerRyan/split/issues/198) and [#199](https://github.com/DetweilerRyan/split/issues/199). Both changed on 2026-12-01: see [standard output and standard error](#standard-output-and-standard-error) and [the line format](#the-line-format).

### Standard output and standard error

This section describes the code on 2026-12-01, when [#201](https://github.com/DetweilerRyan/split/pull/201) merged.

- **The report goes to standard output; standard error carries only a failure that stops the run** ([#199](https://github.com/DetweilerRyan/split/issues/199)). The report is, in the order it's printed, the `--verbose` list, then `CRAP findings:` or `No CRAP findings.`, then, with findings, the `Get help:` line if a help URL is set. Before #199, findings and `Get help:` went to standard error, so `npm run oxcrap | grep grade` and `> crap.txt` held no findings.
- **`CRAP findings:` and `No CRAP findings.` go to the same stream,** as the issue proposed: they're the two forms of one report.
- **The exit status didn't change:** 1 with findings or when oxCrap can't run, 0 otherwise. Whether the check failed is the exit status's job, not the stream's.
- **The precedents,** checked 2026-11-30:
  - **eslint** prints its formatter's report with `console.log`, and fatal errors to standard error ([`lib/cli.js`](https://github.com/eslint/eslint/blob/main/lib/cli.js)).
  - **ruff** writes its report to standard output, prints `All checks passed!` there too, and exits 0, 1 or 2 ([`crates/ruff/src/lib.rs`](https://github.com/astral-sh/ruff/blob/main/crates/ruff/src/lib.rs)).
  - **commitlint,** whose `helpUrl` oxCrap's follows, prints its `Get help:` line with `console.log` ([`cli.ts`](https://github.com/conventional-changelog/commitlint/blob/master/@commitlint/cli/src/cli.ts)).
  - **[clig.dev](https://clig.dev/):** "The primary output for your command should go to `stdout`. … Log messages, errors, and so on should all be sent to `stderr`."
  - **The counterexample is stylelint 16,** which moved its problems to standard error and broke integrations that read standard output ([migration guide](https://stylelint.io/migration-guide/to-16)).
- **The README said to set `pipefail` before piping,** since a pipeline otherwise exits with its last command's status, and `| grep` would hide a failing check.
- **The Stop hook and CI needed no change.** The hook joined standard output and standard error, as its [`command.ts`](../stop-hook/command.ts) still does, so it showed the same text. CI read only `npm run oxcrap`'s exit status.
- **The stream steps sit beside `sees exactly:` rather than splitting it.** The owner chose a `sees exactly:` that reads both streams on [#197](https://github.com/DetweilerRyan/split/pull/197#issuecomment-7294366203), so #199 added steps that say a stream is empty instead of one step per stream.

### The line format

This section describes the code on 2026-12-01, when [#201](https://github.com/DetweilerRyan/split/pull/201) merged, unless a line gives another date.

- **Every line about a function reads `file:line:column: message`, with no `- ` before it** ([#198](https://github.com/DetweilerRyan/split/issues/198)). That covers the findings and the `--verbose` list, in the same form, with `: ` after the location. It was `- file:line name: message`, which the bullet kept from matching the form editors, terminals and CI problem matchers recognise.
- **GNU's coding standards set out the form,** `sourcefile:lineno:column: message`, with columns counting from 1 ([Formatting Error Messages](https://www.gnu.org/prep/standards/html_node/Errors.html)). lizard's warnings use it too.
- **It has a column,** unlike the issue's proposal, which judged a function's line enough to find it. The research below settled it, and the owner can overrule it on [#201](https://github.com/DetweilerRyan/split/pull/201).
  - **Several functions often share a line in TypeScript,** such as two arrows. With `nestedFunctions: "own"`, only the column tells their lines apart.
  - **Comparable tools print one:** tsc, oxlint's `-f unix`, ruff's concise output and gocyclo.
  - **On 2026-12-08, oxCrap kept columns from 0, in UTF-16 units,** as a function's `Position` holds them, and changed one only where it printed it. It added 1, and took 1 off a first-line column after a byte-order mark, as below.
  - **A function's column is where its node starts:** the `function` keyword of a declaration, after any `export`, an arrow's parameters, or a method's or object shorthand's `(`, not its name or `async`.
  - **It counts as tsc and VS Code do, not as GNU does:** in UTF-16 units, with a tab as 1. GNU's page also asks for tab stops every 8 columns and display widths for wide characters, which editors don't use to jump to a column.
  - **From 2026-12-08, a byte-order mark at the start of a file wasn't counted,** since editors and tsc drop it ([#206](https://github.com/DetweilerRyan/split/issues/206)). Before #206, every first-line column in such a file printed 1 higher than an editor shows.
    - **Positions kept the mark, and only the printed column dropped it.** oxCrap matched coverage to functions by position, and Vitest's v8 report counts the mark on line 1.
    - **The evidence,** on 2026-12-08, came from Vitest 5.0.5 with v8 coverage, on two files that differ only by a leading mark. Every first-line column in the report was 1 higher for the marked file. Every other line was the same.
    - **Babel-instrumented reports count the mark too,** such as Jest's default coverage, on 2026-12-08:
      - Jest's [`ScriptTransformer`](https://raw.githubusercontent.com/jestjs/jest/main/packages/jest-transform/src/ScriptTransformer.ts) reads a file as UTF-8 and removes only a shebang, never the mark.
      - `@babel/parser` 7.29.15, which babel-plugin-istanbul instruments with, puts `function` after a mark at column 8, not 7.
      - nyc and `@vitest/coverage-istanbul` weren't checked.
    - **Stripping the mark before parsing was rejected,** though #206 preferred it if both kept the match. It moved oxCrap's first-line positions 1 left of the report's, and the match went wrong. An uncalled arrow after `export const handlers = [` scored 100%. The report put the array's statement, which ran, 1 column right of the array, so at the stripped arrow's start.
    - **Stripping the mark and shifting the report's first-line columns 1 left was rejected too.** It makes two changes where one does, and it changes the report oxCrap is given. A report written without the mark would then be shifted wrongly.
    - **On 2026-12-08, the scenario in `coverage-report.feature` checked both,** from a real Vitest run: it failed with the old columns, and with stripping.
- **A finding about a `@crap-allow` comment points at the comment,** at its first line and its column there, as it already did by line.
- **Findings are sorted together by file, line and column.** Comment findings used to print before the functions' findings, so with a column on every line, `src/a.ts:3:44:` could print before `src/a.ts:1:1:`. A review on [#201](https://github.com/DetweilerRyan/split/pull/201) found it, and the owner chose to sort them ([feedback](https://github.com/DetweilerRyan/split/pull/201#issuecomment-7296045110)). The sort is stable, so a comment and a function at the same place keep the comment first.
- **The `CRAP findings:` and `CRAP scores:` headings stay.** A VS Code single-line problem matcher skips lines that don't match, and VS Code's `$go` matcher, `^([^:]*: )?((.:)?[^:]*):(\d+)(:(\d+))?: (.*)$`, matches this form.
- **`--verbose` lines match a problem matcher too,** so a CI matcher shouldn't run on `--verbose` output. None was built here on 2026-12-01; the README said to leave `--verbose` out where one reads the output.

### What an independent review changed

This section describes the code on 2026-11-23, when [#64](https://github.com/DetweilerRyan/split/pull/64) merged, unless a line gives another date.

A review by a subagent with none of the building session's context ([findings](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7087852542)) led to these fixes:

- **Coverage is matched by real path.** Both the report's paths and the scored files' are resolved through symlinks, with `/` separators, and compared case-insensitively on Windows. Matching by exact text gave false 0% findings through a symlinked config, under macOS's `/var` (a symlink to `/private/var`), and with Windows separators.
- **A report covering none of the scored files is an error,** rather than a 0% finding for every function. It's almost always the wrong report, or one written from another folder.
- **A line holding only a JSX comment counts as a comment line** between a `@crap-allow` and its function. A second `{/* … */}` had broken the match.
- **`..` is refused anywhere in a `files` glob,** not only at its start. A `-c` naming a folder, and a report missing `fnMap` or `f`, are clear errors.
- **The score is compared with the limit to one decimal place,** as it's printed and written in comments, so 30.04 isn't a finding that reads "CRAP 30, over the limit of 30".
- **A `!` in `ignorePatterns` can't bring back what the `.gitignore` lists,** so scoring and the stale-report check agree.
- **Node 22.18, the README's minimum, was tested:** oxCrap's, the hook's and the lint config's tests passed on Node 22.18.0 in a container, with no experimental warnings.

### The folder and its modules

The owner asked to "nest it into it's own folder scripts/crap/ and decompose the script itself so that non real tests can be written for it's constituint parts."

The modules on 2026-12-11:

| Module                           | Does                                                                                            | Tested by                                                                                                |
| :------------------------------- | :---------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| [`oxcrap.ts`](oxcrap.ts)         | Entry point: gives `run.ts` and `files.ts` the real file system and the process                 | [the features](features/): the contract, end to end                                                      |
| [`run.ts`](run.ts)               | Command line: reads the config and the report, refuses a stale one, scores, returns the output  | [`run.test.ts`](run.test.ts)                                                                             |
| [`functions.ts`](functions.ts)   | Parses a file into its functions and comments                                                   | [`functions.test.ts`](functions.test.ts)                                                                 |
| [`complexity.ts`](complexity.ts) | The counting rules                                                                              | [`complexity.test.ts`](complexity.test.ts), [`complexity.property.test.ts`](complexity.property.test.ts) |
| [`recursion.ts`](recursion.ts)   | Finds functions in a recursion cycle, resolving calls by scope                                  | [`recursion.test.ts`](recursion.test.ts), [`recursion.property.test.ts`](recursion.property.test.ts)     |
| [`tables.ts`](tables.ts)         | Finds a module's lookup tables, and counts the reads that stand for branches                    | [`tables.test.ts`](tables.test.ts), [`tables.property.test.ts`](tables.property.test.ts)                 |
| [`allow.ts`](allow.ts)           | Reads `@crap-allow` comments and matches them to functions                                      | [`allow.test.ts`](allow.test.ts)                                                                         |
| [`coverage.ts`](coverage.ts)     | Reads a report; finds files newer than it; shares statements out to functions                   | [`coverage.test.ts`](coverage.test.ts)                                                                   |
| [`config.ts`](config.ts)         | Reads a config with `jsonc-parser`, checks it against the schema with `ajv`; holds the defaults | [`config.test.ts`](config.test.ts)                                                                       |
| [`files.ts`](files.ts)           | Finds the files a config's globs pick out, with the `fs.globSync` it's given                    | [`files.test.ts`](files.test.ts)                                                                         |
| [`check.ts`](check.ts)           | The rules, on plain data                                                                        | [`check.test.ts`](check.test.ts), [`check.property.test.ts`](check.property.test.ts)                     |

- **On 2026-12-11, every module but `oxcrap.ts` took plain values,** such as source text, or a `Host` of file-system calls. Only `oxcrap.ts` touched the real file system, and nothing ran a program.
- **[The Stop hook](../stop-hook/README.md) is outside this folder** because it's the project's hook, not part of the CRAP script. On 2026-11-23, its real test tested it with fake npm scripts, as [its end-to-end test](../stop-hook/stop-hook.real.test.ts) still does.
- **On 2026-12-11, the modules imported each other with `.ts` extensions,** which Node needs to run them by stripping types. So `tsconfig.json` set `allowImportingTsExtensions`, which `noEmit` permits.

### Nothing imported from outside the folder

- **The owner asked for the rule** "that oxcrap must not import anything from outside it's own folder" ([choice](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085786799)), so oxCrap can be lifted out into a project of its own.
- **[Dependency direction](../../docs/engineering/dependency-direction.md) says how it's checked,** and [its sidecar](../../docs/engineering/dependency-direction.meta.md) why rev-dep checks it, what it doesn't catch, and the options not taken.

### Reliability tests

[#65](https://github.com/DetweilerRyan/split/issues/65) asked whether property testing would make oxCrap more reliable. Its riskiest parts are where it meets outside tools: oxc's positions, real TSX syntax and comment handling. So from 2026-11-23, the tests that reached them used real code, or a generator with a known answer.

- **Sanity checks on real code were dropped** ([decision](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227)). The owner said "yes, drop item 1 and keep 2 and 3". On 2026-11-23, its four invariants held by construction:
  - coverage is a ratio of covered statements;
  - the innermost function is a single answer;
  - function ranges come from the parser's offsets;
  - `npm run oxcrap` already checks every `@crap-allow` comment in CI.

#### Reformatting checks

This section describes the test on 2026-12-01, when [#205](https://github.com/DetweilerRyan/split/pull/205) merged, unless a line gives another date.

[`functions.real.test.ts`](functions.real.test.ts) takes each fixture in [`reformat-fixtures/`](reformat-fixtures/) and changes only its layout:

- a blank line before every line;
- an unrelated comment before every line;
- oxfmt at 40 columns with tabs, far from the repository's settings, so it reflows.

It checks that each function's complexity, which functions a `@crap-allow` matches, and any problems stay the same.

- **Inserted lines skip JSX and template literals,** where a new line would change the code's text rather than its layout. The test finds those ranges with oxc-parser.
- **Names aren't compared.** A function's name comes from its source text, such as `seed.items.forEach callback`, so a reflow can change it. It only labels a finding. On 2026-11-23, two callbacks became `(anonymous)` under the 40-column reflow, which this accepts.
- **Fixtures of its own, not the app's code.** Until [#204](https://github.com/DetweilerRyan/split/issues/204) it read the 40 files oxCrap scores in `src/` and `app/`. So an app change could fail a tooling test, a path filter on tooling changes couldn't see that before merge ([#203](https://github.com/DetweilerRyan/split/pull/203)), and a copy of oxCrap lifted out would have to point it at other code. The owner, in a session on 2026-11-30: "i'm not a fan of the oxCrap real tests actually running against the source code in this repo." They chose fixtures over generating code with fast-check, which would need a grammar for JSX, TSX types and comments, and over deleting the test, which found the limitation below.
  - **What the fixtures cover** is what the app's files did: JSX and fragments, handlers in JSX attributes, TSX generics and types, template literals, multi-byte text, hooks, classes and object methods, nested functions and IIFEs. They add what the app's files didn't have: `@crap-allow` comments in each form, including the wrapped callback below, and two that fail. A test in the same file checks those comments match and fail as written, so the reformatting checks don't pass on fixtures with nothing to compare.
  - **Not covered:** a `@crap-allow` comment in a JSX attribute or above a class or object property, which a reflow can detach, as below.
  - **Named `<name>.ts.txt` or `<name>.tsx.txt`,** so lint, formatting, type checking and `oxcrap:tooling` leave them alone; as `.ts` files they would need React types, and oxCrap would score them with no coverage.
- **It found a real limitation, on 2026-11-23.**
  - **The case:** a `@crap-allow` comment applied only to a function starting on the next code line. When oxfmt wrapped a call so its callback started a line later, the comment in `src/store/seedCodec.ts` (`src/sync/seedCodec.ts` from #94 on 2026-11-24) detached.
  - **The decision:** the owner chose to widen the match ([decision](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7107043936)): "option 1". From 2026-11-23, when no function started on that line, the comment applied to the one outermost function in the statement that did. Two such functions stayed an error.
  - **The alternative:** keep the rule, and document that a wrapped call can detach a comment.
  - **Narrowed, from an independent review:** at first "statement" meant any statement or declaration. So a comment above `class C {`, an object literal, or `if (x) {` holding one callback matched a function several lines down. On 2026-11-23 the fallback was narrowed to an expression, a variable declaration, a `return` or an export, and only to a function passed straight to a call. That's the case the decision was for.
  - **Still detached by a wrap, on 2026-11-23:** a class or object property whose function a formatter moves to the next line, and a JSX attribute. This repository had none then.

#### A generator-checked complexity count

This section describes the test on 2026-11-23, when [#71](https://github.com/DetweilerRyan/split/pull/71) merged, unless a line gives another date.

[`complexity.property.test.ts`](complexity.property.test.ts) has a [fast-check](https://github.com/dubzzz/fast-check) property. It builds random functions from a small grammar that records how many branches it writes, and asserts the complexity is 1 plus that number. The grammar includes:

- ifs, else-ifs and loops;
- switches with and without `default`;
- catch and finally;
- `?:`, `&&` chains and logical assignments;
- optional links (`?.`) and default values, in destructuring and in nested functions' parameters;
- nested functions, assigned and passed to calls, whose branches count or not as `counting.nestedFunctions` says.

- **The owner approved fast-check:** "Approve fast-check now" ([decisions](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227)).
  - **Version:** pinned at 4.10.2, published 2026-09-19. 4.11.0 and 4.10.3 were under two weeks old when it was added, against [the dependency rule](../../docs/engineering/dependencies.md#after-approval).
  - **What it brings:** one dependency, `pure-rand`, and no install scripts. It was used by this one test.
- **Why fast-check rather than a seeded generator:** shrinking. With catch clauses no longer counted, it reduced a failure to `try {} catch {}`. Counting a switch's `default:` failed too.
- **Cost:** 500 runs, one per drawn combination of the counting options, in about 0.2 s. The reformatting checks ran under the default counting and with each function on its own, 242 cases in about 4 s, so `npm run test:tooling` went from about 12 s to 12.9 s. By 2026-12-08 the property ran 1,000.
  - **On 2026-12-08, #256 cut it to 400 runs,** for [#253](https://github.com/DetweilerRyan/split/issues/253). On that issue's slow CI run, 1,000 took 4.8 s, near Vitest's default 5 s. With coverage, alone, 1,000 took 0.55 to 0.58 s on 2026-12-08, and 400 take 0.22 to 0.25 s.
  - **The owner chose to lower it in #256,** with mutation testing showing nothing is lost ([decision](https://github.com/DetweilerRyan/split/pull/256#issuecomment-7522283444)). The [call-graph property's entry](#counting-everything-that-branches) gives the mutation runs, which covered this property's files too.
  - **Depth comes from soaking.** A copy without `numRuns`, outside the worktree, passed a two-minute soak on 2026-12-08 with 422,761 inputs.
  - **A nested `function`, not an arrow, was checked only by this property,** found in the fifth review of #256 on 2026-12-08. In `enters`, testing for an arrow in place of any function type passed every example test, since they nested only arrows. No Stryker mutator makes that change. The property failed on it, and so did an example test added that day: "leaves out the branches of a nested function declaration or expression when each is scored on its own".

### A finding is recorded only in its comment or a sidecar

- **The owner, on [#104](https://github.com/DetweilerRyan/split/pull/104#discussion_r4682943348),** 2026-11-24, about `scripts/stop-hook.md`'s example, which quoted `computeReceiptMath`'s real finding: "the crap findings should not be restated here. they're in the code as crap-allow comments. this is in violation of a SST rule. write an issue to clean this up. the only records of crap findings should be in the code or in meta.md files". That became [#111](https://github.com/DetweilerRyan/split/issues/111).
- **Decided on #111** ([recorded](https://github.com/DetweilerRyan/split/issues/111#issuecomment-7140433362)):
  - **"Both, split by fact":** where a finding is recorded is a row in [single source of truth](../../docs/prose/single-source-of-truth.md)'s owner table, and how to show one in another document is an instruction in [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md). Not taken: either document alone.
  - **"No, review only":** no lint check. One was offered that would fail a Markdown file, outside a sidecar, with a line in oxCrap's finding format whose path exists in the repository.
  - **"No, PRs may report figures":** a pull request's description is a snapshot of the change for review, so CRAP testing practices' step that reports an allowed function in the pull request's verification stays.
- **Why an invented example:** a real function's figures are already in its comment, so a copy elsewhere goes stale when the function changes. On 2026-11-24, #104 had to update the example's path when `computeReceiptMath` moved.
- **The search that found it,** on 2026-11-24: across every Markdown file outside a sidecar, for each real `@crap-allow`ed function's name, and for figures next to a real source path. `stop-hook.md`'s example was the only one. oxCrap's README and `.feature` files already used invented functions.

## How it works

Checked against the code on 2026-12-11:

- **`oxc-parser` gives functions, their places and the file's comments in one parse.** Offsets are UTF-16, as JavaScript strings are, and lines and columns come from them in `positions`.
- **Only real comments are read,** so text in a string that looks like a comment is never mistaken for one.
- **Each statement counts toward the function scored for it:** the outermost function around it by default, as complexity counts nested functions, or the innermost with `own` counting. A function with no statements of its own, such as a one-line arrow, is covered when the report shows it was called.
- **Findings label a function by the functions around it,** such as `RoomView > changeDisplayCurrency`. An unnamed function is labelled by what it's assigned to, the call it's passed to (`seed.items.forEach callback`), or its JSX attribute (`onClick`). Labels are only for reading; nothing is keyed on them.

## Options not taken

- **`guide`, printed as written:** a vague name, and a path that wasn't resolved or checked. Replaced by `helpUrl`.
- **`.gitignore` files in subfolders,** which oxlint also reads: not asked for, and the one beside the config covers this repository. Add them if a project relies on nested ones.
- **A hand-written glob matcher and folder walk,** `glob.ts`, replaced before #64 merged on 2026-11-23: Node's `fs.globSync` does the same, stably, from Node 22.17.
- **`tinyglobby`** (installed through Vite and Vitest on 2026-11-23), **`fast-glob`**, **`picomatch`** or **`minimatch`:** each a dependency, for what Node does itself from 22.17.
- **`ignorePatterns` as globs, passed to `fs.globSync`'s `exclude`:** unlike oxlint's gitignore-style patterns, and needing a guess at which patterns named folders.
- **Reading the config with `oxc-parser`,** by parsing it as one JavaScript expression. It accepted syntax oxlint refuses, such as single quotes, unquoted keys, hex numbers and numeric separators. It mishandled a `__proto__` key, and its errors pointed at the wrapped text. The owner rejected it: "that doesn't make any sense at all."
- **Stripping comments and trailing commas by hand, then `JSON.parse`:** the owner didn't trust it ("i don't trust a nieve aprroach").
- **Hand-written type checks for each option,** as the first config reader had before #64 merged on 2026-11-23: they duplicated the schema, which `ajv` applied directly once #64 merged.
- **Reading complexity from oxlint's `complexity` rule,** as the first version did before #64 merged on 2026-11-23. The score was only in its message text, and an oxlint update could change the counts under every comment.
- **A baseline file,** before #64 merged on 2026-11-23 `scripts/crap-baseline.json` and then a commented `crap-baseline.jsonc` with `--baseline` and `--write-baseline`. Its keys break on renames and moves, and rewriting it dropped the reasons. Comparable tools share the problem; see the research above.
- **`--write-baseline` writing the comments into source files:** the owner didn't want the script to modify code.
- **Comparing each function with its score at the merge base,** as Semgrep's `--baseline-commit` does: unnecessary once the comment carries the numbers.
- **Checking only the functions a branch changes,** from `git diff` against the merge base. That was #63's choice, then dropped once comments recorded every exception; see the decisions above. It tied the script to git and to a base ref, and missed an untouched function pushed over the limits.
- **Notices for `@crap-allow` comments a branch adds or changes:** they needed the diff. A reviewer sees those comments in the pull request's own diff.
- **Text-only comment handling,** without a parser. It failed on comments that mention `crap-allow`, swallowed lint directives into the reason, mistook strings for comments, couldn't read JSX comments, and guessed between two functions on one line.
- **A CRAP package from npm** (`crap4ts`, `crap-ts`, `@crap4ts/crap4ts`, `@bladesk/crap-check`, `@barney-media/crap-typescript` and others): about a dozen similar packages all published in 2026, mostly by single maintainers, with no clear original. They fail [dependencies](../../docs/engineering/dependencies.md)' maintenance checks.
- **`@vitest/istanbul-lib-coverage`, to read the coverage report:** it only wraps a simple, stable JSON format.
- **The script running the tests itself,** as it did before #64's third round of feedback, on 2026-11-22: it tied the script to `npm test`. CI also ran the suite twice.
- **A hook mode inside the CRAP script:** it tied the script to Claude Code, and to running lint and the tests.
- **A blocking hook:** #63 chose advice inside the session and a gate in CI.
- **Other ways to enforce the import rule:** in [dependency direction's sidecar](../../docs/engineering/dependency-direction.meta.md#options-not-taken).
- **Mutation testing:** deferred on 2026-11-22, to revisit Stryker for `src/utils/math.ts` and `src/store/seedCodec.ts` in its own issue. [#77](https://github.com/DetweilerRyan/split/issues/77) took it up. On 2026-11-24, #94 moved them to `src/domain/receipt/math.ts`, and to `src/sync/seedCodec.ts` with `src/domain/receipt/receiptSeed.ts`.
- **A `verbose` option in the config,** beside the flag: it's for an occasional check, not every run ([#173](https://github.com/DetweilerRyan/split/issues/173)).
- **Machine-readable output, such as `--format json`:** left for a later issue, until a use for it turns up ([#173](https://github.com/DetweilerRyan/split/issues/173)).

## What would reopen this

- **`oxc-parser` changes its AST shape in an update:** on 2026-12-11, `functions.test.ts` and `complexity.test.ts` would fail first. Fix the module, not the tests.
- **Coverage proves unsteady between runs,** so a comment's numbers drift without a code change: compare within a tolerance instead of exactly.
- **Agents game the score** in ways review misses, such as tests that run code without checking it: take up mutation testing.
- **The project runs only part of its suite before oxCrap,** such as the Stop hook running only related tests ([`../stop-hook/README.meta.md`](../stop-hook/README.meta.md#what-would-reopen-this)): a partial run's report needs oxCrap to know which functions it covers, so revisit the stale-report rule.
- **Coverage on every `npm test` costs too much:** move it to a separate script, such as `test:coverage`, and run that before `npm run oxcrap`.
- **oxCrap scores generated code or very large files,** where the cycle check's O(V·(V+E)) shows, as it did on 2026-11-23 at about half a second for 2,000 functions in one chain: replace `reachable` with a linear strongly-connected-components algorithm, Tarjan or Kosaraju, written as one function whose index, stack and visited set are local to it. Don't go back to a class; the walks cost about the same either way ([feedback](https://github.com/DetweilerRyan/split/pull/81#issuecomment-7113779869)).
- **A table arrives by another route:** a namespace import (`import * as t`), a re-export (`export { T } from './t'`), a default import of a table or a function (`import T from './t'`), a package import, a table built by a function or with a spread, or another name for it (`const U = T`). On 2026-11-24, none was followed; follow the one that turns up.
- **A chain of `===` moved into a `Set` gets past review** to pass a limit: revisit #263's option (b), counting per entry only when the table holds rules.
- **Membership is tested another way:** `Object.hasOwn(O, k)`, `A.indexOf(x) >= 0` or `A.some(…)` on a static table. On 2026-11-24, none was counted; count the one that turns up as membership.
