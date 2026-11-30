Feature: Listing every function's score
  With --verbose, the check also lists every function it scored, by file and in source
  order, so a developer can see what each one scored and that it was scored at all. The findings,
  and whether the check passes, stay as they are.

  Scenario: Every function is listed by file and line, with its numbers, before the findings
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts"
    And Dana has a file "src/rate.ts":
      """
      export function rate(n: number) {
        return n > 0 ? n : 0;
      }
      
      export function round(n: number) {
        return Math.round(n);
      }
      """
    And Dana's tests ran none of "src/grade.ts"
    And Dana's tests ran all of "src/rate.ts"
    When Dana runs "oxcrap --verbose --coverage coverage.json src"
    Then Dana's check fails
    And Dana sees exactly:
      """
      CRAP scores:
      src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%, over the limits
      src/rate.ts:1:8: rate: CRAP 2, complexity 2, coverage 100%
      src/rate.ts:5:8: round: CRAP 1, complexity 1, coverage 100%
      
      CRAP findings:
      src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
      """
    And Dana sees nothing on standard error

  Scenario: With no findings, the list comes before the usual line, and the check passes
    Given Dana has a function "grade" with complexity 6 in "src/grade.ts"
    And Dana's tests ran all of "src/grade.ts"
    When Dana runs "oxcrap --verbose --coverage coverage.json src"
    Then Dana's check passes
    And Dana sees exactly:
      """
      CRAP scores:
      src/grade.ts:1:8: grade: CRAP 6, complexity 6, coverage 100%
      
      No CRAP findings.
      """

  Scenario: A function over the limits that its comment allows is listed as allowed
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts"
    And Dana has written "// @crap-allow CRAP 156, complexity 12. One per rate." above "grade" in "src/grade.ts"
    And Dana's tests ran none of "src/grade.ts"
    When Dana runs "oxcrap --verbose --coverage coverage.json src"
    Then Dana's check passes
    And Dana sees exactly:
      """
      CRAP scores:
      src/grade.ts:2:8: grade: CRAP 156, complexity 12, coverage 0%, over the limits, allowed by its @crap-allow comment
      
      No CRAP findings.
      """

  Scenario: A function whose comment's numbers are out of date is listed as over the limits, not allowed
    Given Dana has a function "grade" with complexity 13 in "src/grade.ts"
    And Dana has written "// @crap-allow CRAP 156, complexity 12. One per rate." above "grade" in "src/grade.ts"
    And Dana's tests ran none of "src/grade.ts"
    When Dana runs "oxcrap --verbose --coverage coverage.json src"
    Then Dana's check fails
    And Dana sees exactly:
      """
      CRAP scores:
      src/grade.ts:2:8: grade: CRAP 182, complexity 13, coverage 0%, over the limits
      
      CRAP findings:
      src/grade.ts:1:1: grade: CRAP 182, complexity 13, coverage 0%, but its @crap-allow comment says CRAP 156, complexity 12. Update the comment to `// @crap-allow CRAP 182, complexity 13.`, and check its reason still holds.
      """

  Scenario: When no function was scored, the list says so
    Given Dana has a file "src/keep.ts" with no functions
    And Dana's tests ran none of "src/keep.ts"
    When Dana runs "oxcrap --verbose --coverage coverage.json src"
    Then Dana's check passes
    And Dana sees exactly:
      """
      CRAP scores: no functions to score.
      
      No CRAP findings.
      """

  Scenario: Without --verbose, only the findings are printed
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts"
    And Dana's tests ran none of "src/grade.ts"
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana's check fails
    And Dana sees exactly:
      """
      CRAP findings:
      src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
      """
    And Dana sees nothing on standard error
