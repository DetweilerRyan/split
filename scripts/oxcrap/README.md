# oxCrap

oxCrap finds the functions most likely to break when someone changes them: the ones that are both complex and poorly tested. It scores every function by **CRAP** and fails when one is over the limits, unless a comment above it records why it's allowed to be.

It reads source files and a coverage report, and nothing else. It never runs your tests, never runs git, and never writes to your code.

## What CRAP measures

CRAP stands for Change Risk Anti-Patterns. Alberto Savoia and Bob Evans introduced it in 2007 for the Java tool crap4j. It combines two numbers for each function:

```text
CRAP = complexity² × (1 − coverage)³ + complexity
```

- **Complexity** is cyclomatic complexity: 1 for a function with no branches, plus 1 for each way its path can split, such as an `if`, a loop or a `&&`. It roughly counts the tests needed to run every path once.
- **Coverage** is the share of the function's statements that the tests ran, from 0 to 1.

Untested complexity costs the most. The squares and cubes make a complex function with no tests score far higher than either number alone would suggest. Tests bring the score down fast, and full coverage brings it down to the complexity itself:

| Complexity | Coverage | CRAP |
| ---------: | -------: | ---: |
|          5 |       0% |   30 |
|          5 |     100% |    5 |
|         12 |       0% |  156 |
|         12 |      50% |   30 |
|         12 |     100% |   12 |

So there are two ways to bring a score down:

- **Add tests,** which changes no behaviour.
- **Split the function into simpler ones.** Only this works when a fully tested function is still too complex, which is why there's a limit on complexity as well as on CRAP.

CRAP rewards coverage, so it is only as honest as the tests behind it. A test that runs code without checking what it does raises coverage all the same. Read the score as a pointer to where to look, not as proof that the code is safe.

## How oxCrap scores

- **Complexity** is counted by oxCrap itself, by parsing each file with [`oxc-parser`](https://www.npmjs.com/package/oxc-parser). The rules are in [`complexity.ts`](complexity.ts). They're close to ESLint's `complexity` rule but not the same, so don't compare its numbers with another tool's.
  - **Everything that branches counts, by default:** a nested function's branches, callbacks included, count towards the outermost function around it, which is the one scored. So do default values, in parameters and in destructuring, each `?.`, each `break` or `continue` to a label, and a function in a recursion cycle, which adds 1. Each non-default `case` and each `&&`, `||` and `??` adds 1. The [`counting`](#configuration) option turns any of these off, or counts a whole `switch`, or a run of the same operator, once.
  - **A higher-order call doesn't count** in itself: `items.filter(…)` adds only what its callback holds.
  - **A recursion cycle is found within the file,** following calls as JavaScript resolves them. The rules are in [`recursion.ts`](recursion.ts):
    - **A bare `f()` or `new f()`** reaches the function bound to `f` in the nearest scope, so a parameter, local, or catch or loop variable of that name hides it. A static block's locals stay in the block, and a default value sees the parameters and the scopes around the function, not the body's locals.
    - **`this.f()` or `this.#f()`** reaches the method or function-valued field of that name in the class around it, unless a non-arrow function in between has its own `this`. A private name never reaches a public one, nor a public one a private one. In a static method, static field or static block, `this` is the class and reaches only static members; anywhere else in the class it's the instance and reaches only instance members. A computed key keeps the `this` around the class. A field hides a method of its name on its own side, so from an instance's `this` an instance field that holds no function leaves the call reaching nothing, and the same goes for a static field from the class's. An `accessor` is a method: of two members of the same name, the later wins.
    - **Calls through other objects, variables or files** aren't followed.
  - **Reading a lookup table counts the decisions it stands for,** so moving a `switch` into a table of functions doesn't lower the score. The rules are in [`tables.ts`](tables.ts):
    - **Which tables count:** a `const` at a file's top level, built from literals: `new Set([…])`, `new Map([[k, v], …])`, an object or an array, optionally in `as`, `satisfies` or `Object.freeze`. Entries the top level adds with `.set`, `.add` or `T.k = v` count too, as a statement or exported with `export =` or `export default`, but a table any function changes is state, not a table, and doesn't count. A table brought in by a named import counts as it does in its own file, when the import names the module by a relative path or through an alias in `paths`, such as `@/*`, in the nearest `tsconfig.json`: in the config's folder, or the current folder without a config, or the closest folder above it. oxCrap reads each target from that `tsconfig.json`'s folder, as TypeScript 7 does, and reads neither `baseUrl`, which TypeScript 7 refuses, nor `extends`. It fails the run when it can't read the file. An import from a package isn't followed. A parameter or local of the same name hides the table, as it does in JavaScript, so reading it doesn't count.
    - **A dispatch table,** whose entries hold a function, declared in the file (exported, default-exported or not) or imported by name, as a table can be, read with a key known only at run time, `T[k]` or `T.get(k)`, adds one per entry, as a `switch` with that many cases does. A literal key, a template with no `${}`, or no key at all, as in `T.get()`, is known before it runs, so the read adds nothing.
    - **A membership test,** `S.has(x)`, `A.includes(x)`, `M.has(k)` or `k in O`, adds 1, whatever the table's size. It's one decision with two outcomes, in or out, however many values it checks.
    - **A call through a computed member,** `x[k]()` or `this[name]()`, adds 1, unless `x` is a dispatch table, whose read counts already.
    - **A table of plain values** adds nothing: `CODES[region]` runs the same code whatever the key.
  - **The [`counting`](#configuration) option turns these off** with `lookupTables`, and follows `switchCases`: with `once`, a dispatch adds 1. `logicalOperators` doesn't change a membership test, which adds 1 under `each` and `sequence` alike.
- **Coverage** comes from an istanbul JSON coverage report, the `coverage-final.json` that Vitest, Jest and nyc can all write. Each statement counts toward the function scored for it: the outermost one around it, or with nested functions scored on their own, the innermost. Files are matched to the report by their real paths, so a symlink in the way doesn't matter.
- **The limits** come from the [config](#configuration): a function fails when its CRAP score or its complexity is over its limit.
- **Which files** come from the config too. By default, every JavaScript and TypeScript file is scored, except tests (`*.test.*`, `*.spec.*`), `node_modules`, folders whose names start with a dot, and whatever the `.gitignore` beside the config lists.

## Usage

```sh
node scripts/oxcrap/oxcrap.ts [-c <config>] [--coverage <report>] [--help-url <url>] [--verbose] [<path>...]
```

| Argument                  | Meaning                                                                                                                                                                                                                                    |
| :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-c`, `--config <config>` | The config file to read. Without it, oxCrap reads `.oxcraprc.json` or `.oxcraprc.jsonc` from the current directory if there is one, and uses the defaults if not.                                                                          |
| `--coverage <report>`     | The istanbul JSON coverage report, such as `coverage/coverage-final.json`, from a test run of the code as it is now. Overrides the config's `coverage`; one of the two is needed.                                                          |
| `--help-url <url>`        | Where to get help when there are findings, as commitlint's `helpUrl` is: a URL, shown as it is, or a path from the current directory, which must exist. Printed as `Get help: <url>` under the findings. Overrides the config's `helpUrl`. |
| `--verbose`               | Also list every function scored, with its numbers, before the findings, as [Output](#output) shows. The findings and the exit status don't change.                                                                                         |
| `<path>...`               | Folders or files to score, from the current directory, in place of the config's `files`. A folder means every JavaScript and TypeScript file in it.                                                                                        |

Run your tests with coverage first, then oxCrap. With Vitest, for example:

```sh
npx vitest run --coverage.enabled --coverage.reporter=json
node scripts/oxcrap/oxcrap.ts --coverage coverage/coverage-final.json src
```

**It refuses a report older than any file it finds,** tests included, so a stale report can't make a function look covered. Run the tests again, and the report is fresh.

**It exits with 0** when there are no findings, and **with 1** when there are findings or it can't run: a missing or invalid config, a missing help file, a missing or stale report, a report that covers none of the files being scored, a missing path, no files to score, or a file that doesn't parse.

**Run `set -o pipefail` before piping its output,** such as through `| grep` or `| tee`. Without it, the pipeline exits with the last command's status, not oxCrap's.

## Configuration

oxCrap's config follows oxlint's and oxfmt's:

- **The file:** `.oxcraprc.json` (or `.oxcraprc.jsonc`) in the folder you run it from, or the file `-c` names.
- **The format:** JSON, with comments and trailing commas allowed.
- **The schema:** a `$schema` key pointing at [`configuration_schema.json`](configuration_schema.json) lets editors check the file and complete its options.

```jsonc
{
  "$schema": "./scripts/oxcrap/configuration_schema.json",
  "files": ["src/**/*.{ts,tsx}"],
  "ignorePatterns": ["node_modules/", ".*/", "*.test.*", "*.spec.*"],
  "limits": { "crap": 30, "complexity": 10 },
  "coverage": "coverage/coverage-final.json",
  // Printed as "Get help: docs/crap.md" under any findings.
  "helpUrl": "docs/crap.md",
}
```

| Option           | Meaning                                                                                                                                                                                                                                                                                                    | Default                                                                                                                                                                                                  |
| :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `files`          | Globs of the files to score.                                                                                                                                                                                                                                                                               | `["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"]`                                                                                                                                                               |
| `ignorePatterns` | Patterns left out of scoring, in gitignore style. A folder that matches isn't searched. Setting this replaces the default list.                                                                                                                                                                            | `["node_modules/", ".*/", "*.test.*", "*.spec.*"]`                                                                                                                                                       |
| `limits`         | The highest `crap` score and `complexity` a function may have. Either can be left out.                                                                                                                                                                                                                     | `{ "crap": 30, "complexity": 10 }`                                                                                                                                                                       |
| `counting`       | What counts towards complexity: `nestedFunctions` (`"enclosing"` or `"own"`), `switchCases` (`"each"` or `"once"`), `logicalOperators` (`"each"` or `"sequence"`), and `defaultValues`, `optionalChaining`, `recursion`, `labelledJumps` and `lookupTables` (each `true` or `false`). Any can be left out. | `{ "nestedFunctions": "enclosing", "defaultValues": true, "optionalChaining": true, "switchCases": "each", "logicalOperators": "each", "recursion": true, "labelledJumps": true, "lookupTables": true }` |
| `coverage`       | The coverage report's path.                                                                                                                                                                                                                                                                                | none, so `--coverage` is needed                                                                                                                                                                          |
| `helpUrl`        | Where to get help when there are findings: a URL, or a path from the config's folder, which must exist.                                                                                                                                                                                                    | none                                                                                                                                                                                                     |

- **Paths and globs in a config are read from the config's folder,** and a config covers only that folder, as oxlint's does. oxCrap refuses a `files` glob that reaches outside it, with `..` anywhere in it. Paths on the command line are read from the current directory.
- **`files` are globs,** as Node's [`fs.globSync`](https://nodejs.org/api/fs.html#fsglobsyncpattern-options) takes them: `**` for any number of folders, `*` for any characters but `/`, `?` for one character, and `{a,b}` for either alternative. A folder given on the command line can't have glob characters in its name; list it in `files` instead.
- **`ignorePatterns` are gitignore-style,** as oxlint's are, matched by the [`ignore`](https://www.npmjs.com/package/ignore) package:
  - `name/` matches a folder of that name at any depth, and `*.test.*` a file at any depth;
  - a pattern with a `/` before its end is anchored to the config's folder;
  - `!` brings back a file an earlier pattern left out, though not one the `.gitignore` lists.
- **The `.gitignore` in the config's folder is read too,** as oxlint reads one (or in the current folder, without a config). What it lists isn't scored, and doesn't count against the coverage report, so generated files written after the tests ran can't make the report look stale. `.gitignore` files in subfolders aren't read.
- **The command line overrides the config,** option by option; paths given on the command line replace `files`.
- **The config is checked against [`configuration_schema.json`](configuration_schema.json),** the schema editors use. An option oxCrap doesn't know, or a value of the wrong kind, is an error naming the option, and every problem is reported at once, so a typo can't quietly fall back to a default. So is a config whose `files` match nothing.

### Output

**The report goes to standard output:** the `--verbose` list, then the findings or `No CRAP findings.`, then, with findings, the `Get help:` line if a help URL is set. **Standard error carries only a problem that stops the run,** such as a missing report.

**Each line about a function reads `file:line:column: message`,** the form compilers print, which editors and CI problem matchers recognise. The column counts from 1, in UTF-16 code units, as tsc and VS Code count it. It skips a byte-order mark at the start of a file. A finding about a `@crap-allow` comment points at the comment. Findings are listed by file, line and column, a comment's among the functions'.

With no findings, it prints `No CRAP findings.` Otherwise it lists each finding, and says what to do about it:

```text
CRAP findings:
src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
src/rate.ts:1:1: rate: CRAP 182, complexity 13, coverage 0%, but its @crap-allow comment says CRAP 156, complexity 12. Update the comment to `// @crap-allow CRAP 182, complexity 13.`, and check its reason still holds.

Get help: docs/crap.md
```

With `--verbose`, it first lists every function it scored, by file and in source order, one per line, so you can check what a function scored and that it was scored at all. A function over the limits says so, and one its `@crap-allow` comment allows says that too. The findings follow as usual:

```text
CRAP scores:
src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%, over the limits
src/rate.ts:1:8: rate: CRAP 2, complexity 2, coverage 100%
src/rate.ts:5:8: round: CRAP 1, complexity 1, coverage 100%

CRAP findings:
src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
```

With `nestedFunctions` set to `"enclosing"`, the default, a nested function isn't listed on its own; with `"own"`, it is.

**Leave out `--verbose` where a problem matcher reads the output,** since its lines are in the same form as the findings and would match too.

A function inside another is named with the functions around it, such as `RoomView > changeDisplayCurrency`. An unnamed one is named by what it's assigned to, the call it's passed to (`items.forEach callback`), or its JSX attribute (`onClick`). One that's called where it's written, such as an IIFE with or without brackets, is `(anonymous)`.

## Allowing a function over the limits

Sometimes a function is better left over the limits. Say so with a comment that starts with `@crap-allow` directly above the function, giving its current numbers and the reason:

```ts
// @crap-allow CRAP 210, complexity 14. One branch per form field.
export function RestaurantModal() {
```

For a reason longer than a line, use a block comment. Inside JSX, use `{/* … */}` on the line above the handler:

```ts
/* @crap-allow CRAP 210, complexity 14. One branch per form field; splitting it would scatter
   the form's validation across files. */
export function RestaurantModal() {
```

- **The numbers must be the function's current CRAP score and complexity,** exactly as a finding prints them. oxCrap checks every comment against its function, and fails on one whose numbers don't match, whether the function got worse or better, and even when its code didn't change. The comment is a ratchet: any change to the function's risk shows up as an edit to it.
- **Update the comment by hand when the numbers change,** and check the reason still holds.
- **Give a reason after the numbers.** A comment with no reason fails.
- **Put it above the function that's scored.** With nested functions counting towards the one around them, that's the outermost function. A comment above a nested function fails, and says which function to move it to.
- **Put the function on the line below the comment, on a line of its own.** Other comments, such as a lint directive or a doc comment, can sit between them. If no function starts on the line below, the comment applies to the one function passed to a call in the statement that starts there, such as a callback a formatter wrapped onto the next line. That statement must be an expression, a variable declaration, a `return` or an export. A comment that isn't directly above a function fails. So does one above a line where two functions start, or above a statement passing two to calls.
- **Delete the comment when the function is within the limits again.** A comment on a function within the limits fails.

A comment that mentions `@crap-allow` without starting with it is ignored, so prose can talk about one.

## Requirements

- **Node.js 22.18 or later, or 23.6 or later,** which run TypeScript files directly by stripping their types. Its tests pass on Node 22.18 and 26.
- **Four packages:**
  - [`oxc-parser`](https://www.npmjs.com/package/oxc-parser) parses the code;
  - [`jsonc-parser`](https://www.npmjs.com/package/jsonc-parser) reads the config and `tsconfig.json`;
  - [`ajv`](https://ajv.js.org/) checks the config against its schema;
  - [`ignore`](https://www.npmjs.com/package/ignore) matches `ignorePatterns`.

oxCrap imports nothing from outside this folder, so it can be lifted out into a project of its own. In this repository, `npm run lint` checks that, as [dependency direction](../../docs/engineering/dependency-direction.md) describes.

## In this repository

- **`npm test` writes the app's coverage report,** and **`npm run oxcrap:app`** runs oxCrap with the repository's [`.oxcraprc.json`](../../.oxcraprc.json), which leaves out tests, stories and test helpers (`*.testing.*`), as a [definition-of-done check](../../AGENTS.md#definition-of-done). CI runs both. The Claude Code [Stop hook](../stop-hook/README.md) runs oxCrap on the files a session changed, with the coverage of the tests it ran for them.
- **oxCrap scores itself too:** `npm run test:tooling` writes `coverage-tooling/`, and `npm run oxcrap:tooling` then runs [`.oxcraprc.json`](.oxcraprc.json) in this folder, which scores this folder's code but not its tests or `features/`. [Tooling testing](../../docs/engineering/testing/tooling-testing.md#running-them) says when the definition of done runs the two.
- **`npm run oxcrap` scores both,** the app, then oxCrap.
- **[CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md)** says how to respond to a finding here.
- **[`oxcrap.meta.md`](oxcrap.meta.md)** holds the reasons behind oxCrap's design and the options not taken.
- **oxCrap's own tests** are tooling tests, run by `npm run test:tooling`. Its modules have unit tests beside them, and only those count towards its own score. [`oxcrap.ts`](oxcrap.ts) only connects [`run.ts`](run.ts) and [`files.ts`](files.ts) to the file system, so the command line's logic is unit-tested through `run.ts`, and finding files through `files.ts`, over files in memory. Its contract, what it reads, prints and exits with, is tested end to end by the Gherkin features in [`features/`](features/), as [feature testing conventions](../../docs/engineering/testing/feature-testing-conventions.md#feature-contracts-for-deep-modules) describes.
