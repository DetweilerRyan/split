Feature: Scoring functions
  The check scores every function in the code it's given, from its complexity and the share of it
  the tests ran, and fails on any function over the limits.

  Scenario: A function over the limits fails, with the comment that would allow it and where to get help
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts", which the tests ran none of
    And Dana has a help page "HELP.md"
    When Dana runs "oxcrap --coverage coverage.json --help-url HELP.md src"
    Then Dana's check fails
    And Dana sees exactly:
      """
      CRAP findings:
      src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
      
      Get help: HELP.md
      """

  Scenario: A function the tests run all of passes
    Given Dana has a function "grade" with complexity 6 in "src/grade.ts", which the tests ran all of
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana's check passes
    And Dana sees "No CRAP findings."
    And Dana sees nothing on standard error

  Scenario: A folder's files are scored at any depth, but not its tests
    Given Dana has these functions, which the tests ran none of:
      | file             | function | complexity |
      | src/deep/rank.ts | rank     |         12 |
      | src/rank.test.ts | rankTest |         12 |
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana's check fails
    And Dana sees "src/deep/rank.ts:1:8: rank: CRAP 156"
    And Dana doesn't see "rankTest"

  Scenario: A folder's node_modules and dot-folders aren't scored
    Given Dana has these functions, which the tests ran none of:
      | file                          | function | complexity |
      | src/rank.ts                   | rank     |         12 |
      | src/node_modules/lib/index.ts | lib      |         12 |
      | src/.cache/built.ts           | built    |         12 |
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana sees "src/rank.ts:1:8: rank: CRAP 156"
    And Dana doesn't see "lib:"
    And Dana doesn't see "built:"

  Scenario: A folder named like a glob character class is searched like any other
    Given Dana has a function "view" with complexity 12 in "app/r/[room]/view.ts", which the tests ran none of
    When Dana runs "oxcrap --coverage coverage.json app"
    Then Dana's check fails
    And Dana sees "app/r/[room]/view.ts:1:8: view: CRAP 156"

  Scenario: Files are named from the folder the check runs in
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts", which the tests ran none of
    When Dana runs "oxcrap --coverage ../coverage.json ." in "src"
    Then Dana's check fails
    And Dana sees exactly:
      """
      CRAP findings:
      grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
      """

  Scenario: A single file named on the command line is the only one scored
    Given Dana has these functions, which the tests ran none of:
      | file         | function | complexity |
      | src/grade.ts | grade    |         12 |
      | src/rank.ts  | rank     |         12 |
    When Dana runs "oxcrap --coverage coverage.json src/grade.ts"
    Then Dana sees "src/grade.ts:1:8: grade: CRAP 156"
    And Dana doesn't see "rank"

  Scenario: A path that doesn't exist is an error
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    When Dana runs "oxcrap --coverage coverage.json lib"
    Then Dana's check fails
    And Dana sees:
      """
      No file or folder at "lib".
      """
    And Dana sees nothing on standard output

  Scenario: With no coverage report given, the check says how to give one
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    When Dana runs "oxcrap src"
    Then Dana sees:
      """
      Usage: node scripts/oxcrap/oxcrap.ts [-c <config>] [--coverage <report>] [--help-url <url>] [--verbose] [<path>...]
      Give the coverage report with --coverage, or as "coverage" in .oxcraprc.json.
      """

  Scenario: A table imported through the tsconfig.json's alias still counts its cases
    Given Dana has a file "tsconfig.json":
      """
      { "compilerOptions": { "paths": { "@/*": ["./lib/*"] } } }
      """
    And Dana has a file "lib/rules.ts":
      """
      export const RULES = { k0: () => 0, k1: () => 1, k2: () => 2, k3: () => 3, k4: () => 4, k5: () => 5, k6: () => 6, k7: () => 7, k8: () => 8, k9: () => 9 };
      """
    And Dana has a file "src/grade.ts", which the tests ran none of:
      """
      import { RULES } from '@/rules';
      export function grade(k: string) {
        return RULES[k]();
      }
      """
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana's check fails
    And Dana sees "src/grade.ts:2:8: grade: CRAP 132, complexity 11, coverage 0%."
