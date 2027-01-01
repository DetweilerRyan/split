# Engineering index: reasons

Why the [engineering index](README.md)'s rows are as they are. Read this only when changing or questioning it. Following the index needs nothing from this file.

## The rows

- **Each row is written as [A pointer's "Read when"](../prose/single-source-of-truth.md#a-pointers-read-when) says.** [Its sidecar](../prose/single-source-of-truth.meta.md#a-pointers-read-when) has the reasons, and the study behind them.
- **Code design principles has no row.** The index's opening lines name it, in the words of the trigger [its sidecar](code-design-principles.meta.md#the-document) records. A row for it would match every change to code, so it would choose nothing.
  - **Option not taken: a row for each principle, with the construct that engages it,** such as a new parameter that takes a store. It would say which principle a change engages. It is also a second list of the principles, kept by hand.
  - **Cost:** nothing tells a reader which principle a change engages.
  - **Reopen when:** reviews keep missing a rule that only the principles state.
- **The Testing row says what sends a reader to the testing index, not what each of its rows says.**
  - **Option not taken: a digest of the testing index's rows.** On 2026-12-31 the row was one, kept by hand. It left out the three clauses written for a change with no test in it.
  - **Why "changing what code does":** the testing documents hold rules for a change with no test in it. A bug fixed is one, and so is a fake left out of step. A row keyed to a test file can't fire for a test that isn't there.
  - **Cost:** the row matches most changes to code, so most readers open the testing index.
- **The rows are long on purpose.** Each clause is there for a situation the study found a row missing.
  - **Reopen when:** a replay shows a clause choosing its guide where no rule of the guide applies.
