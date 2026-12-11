Feature: Leaving files out
  The check leaves out what the .gitignore beside its config lists, as oxlint does, and what the
  config's ignorePatterns list, read as a .gitignore is. Without a config, the .gitignore read is
  the one in the folder the check runs in.

  Scenario: What the .gitignore lists is left out
    Given Dana has these functions, which the tests ran none of:
      | file                   | function | complexity |
      | src/grade.ts           | grade    |         12 |
      | src/generated/types.ts | types    |         12 |
    And Dana has a file ".gitignore":
      """
      generated/
      """
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana sees "src/grade.ts:1:8: grade: CRAP 156"
    And Dana doesn't see "types:"

  Scenario: A gitignored file written after the tests ran doesn't make the report stale
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    And Dana has a file ".gitignore":
      """
      *.gen.js
      """
    And Dana has added a file "src/api.gen.js" with no functions since the tests ran
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana's check passes

  Scenario: The .gitignore read is the one beside the config, not in the folder the check runs in
    Given Dana has these functions, which the tests ran none of:
      | file                  | function | complexity |
      | web/src/legacy/old.ts | old      |         12 |
      | web/src/grade.ts      | grade    |          1 |
    And Dana has a file "web/.gitignore":
      """
      legacy/
      """
    And Dana has a file "web/crap.json":
      """
      { "files": ["src/**/*.ts"], "coverage": "../coverage.json" }
      """
    When Dana runs "oxcrap -c web/crap.json"
    Then Dana sees "No CRAP findings."

  Scenario: A ! in ignorePatterns can't bring back what the .gitignore lists
    Given Dana has these functions, which the tests ran none of:
      | file           | function | complexity |
      | src/keep.ts    | keep     |          1 |
      | src/api.gen.ts | api      |         12 |
    And Dana has a file ".gitignore":
      """
      *.gen.ts
      """
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "ignorePatterns": ["!api.gen.ts"] }
      """
    When Dana runs "oxcrap"
    Then Dana sees "No CRAP findings."

  Scenario: ignorePatterns leave out a folder they name at any depth, as a .gitignore does
    Given Dana has these functions, which the tests ran none of:
      | file                   | function | complexity |
      | src/grade.ts           | grade    |         12 |
      | src/deep/legacy/old.ts | old      |         12 |
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "ignorePatterns": ["legacy/"] }
      """
    When Dana runs "oxcrap"
    Then Dana sees "src/grade.ts:1:8: grade: CRAP 156"
    And Dana doesn't see "old:"

  Scenario: A ! in ignorePatterns brings back a file an earlier pattern left out, as in a .gitignore
    Given Dana has these functions, which the tests ran none of:
      | file            | function  | complexity |
      | src/a.gen.ts    | generated |         12 |
      | src/keep.gen.ts | kept      |         12 |
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "ignorePatterns": ["*.gen.ts", "!keep.gen.ts"] }
      """
    When Dana runs "oxcrap"
    Then Dana sees "src/keep.gen.ts:1:8: kept: CRAP 156"
    And Dana doesn't see "generated:"
