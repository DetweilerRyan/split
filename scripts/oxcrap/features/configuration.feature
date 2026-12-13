Feature: Configuring the check
  A config file sets which files are scored, the limits, the coverage report and where to get
  help. Its paths are read from its own folder, and it covers only that folder.

  Scenario: The check reads .oxcraprc.json in the folder it runs in, comments and all
    Given Dana has these functions, which the tests ran none of:
      | file           | function | complexity |
      | lib/grade.ts   | grade    |         12 |
      | src/ignored.ts | ignored  |         12 |
    And Dana has a file ".oxcraprc.json":
      """
      {
        // Comments are allowed, as in oxlint's and oxfmt's configs.
        "files": ["lib/**/*.ts"],
        "coverage": "coverage.json",
      }
      """
    When Dana runs "oxcrap"
    Then Dana sees "lib/grade.ts:1:8: grade: CRAP 156"
    And Dana doesn't see "ignored"

  Scenario: A config named with --config has its paths read from its own folder
    Given Dana has these functions, which the tests ran none of:
      | file             | function  | complexity |
      | web/src/grade.ts | grade     |         12 |
      | src/elsewhere.ts | elsewhere |         12 |
    And Dana has a file "web/crap.json":
      """
      { "files": ["src/**/*.ts"], "coverage": "../coverage.json" }
      """
    When Dana runs "oxcrap --config web/crap.json"
    Then Dana sees "web/src/grade.ts:1:8: grade: CRAP 156"
    And Dana doesn't see "elsewhere"

  Scenario: Files are named from the folder the check runs in, wherever its config is
    Given Dana has a function "grade" with complexity 12 in "web/src/grade.ts", which the tests ran none of
    And Dana has a file "web/crap.json":
      """
      { "files": ["src/**/*.ts"], "coverage": "../coverage.json" }
      """
    When Dana runs "oxcrap -c crap.json" in "web"
    Then Dana sees exactly:
      """
      CRAP findings:
      src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.
      """

  Scenario Outline: A files glob with ".." in it is refused
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "files": ["<glob>"] }
      """
    When Dana runs "oxcrap"
    Then Dana sees:
      """
      can't reach outside the config's folder, as "<glob>" does.
      """

    Examples:
      | glob                 |
      | src/../../other/*.ts |
      | {src,../other}/*.ts  |

  Scenario: A folder given as the config is refused
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    When Dana runs "oxcrap -c src"
    Then Dana sees:
      """
      "src" is a folder, not a config file.
      """

  Scenario: A config's files can't reach outside its folder
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts", which the tests ran none of
    And Dana has a file "web/crap.json":
      """
      { "files": ["../src/**/*.ts"], "coverage": "../coverage.json" }
      """
    When Dana runs "oxcrap -c web/crap.json"
    Then Dana sees:
      """
      "web/crap.json": "files" can't reach outside the config's folder, as "../src/**/*.ts" does.
      """

  Scenario: A path outside the folder the check runs in is refused
    Given Dana has a file "web/keep.ts" with no functions
    And Dana has a function "grade" with complexity 12 in "src/grade.ts", which the tests ran none of
    When Dana runs "oxcrap --coverage ../coverage.json ../src" in "web"
    Then Dana sees:
      """
      "../src" is outside ".", the folder oxCrap scores.
      """

  Scenario: The config's limits and ignorePatterns are used
    Given Dana has these functions, which the tests ran none of:
      | file              | function | complexity |
      | src/grade.ts      | grade    |         12 |
      | src/legacy/old.ts | old      |         31 |
    And Dana has a file ".oxcraprc.json":
      """
      {
        "coverage": "coverage.json",
        "limits": { "crap": 200, "complexity": 20 },
        "ignorePatterns": ["**/legacy/**"]
      }
      """
    When Dana runs "oxcrap"
    Then Dana's check passes
    And Dana sees "No CRAP findings."

  Scenario: The command line overrides the config: paths replace its files, and options its settings
    Given Dana has a function "grade" with complexity 12 in "src/grade.ts", which the tests ran none of
    And Dana has a file ".oxcraprc.json":
      """
      { "files": ["lib/**/*.ts"], "coverage": "old.json" }
      """
    When Dana runs "oxcrap --coverage coverage.json src"
    Then Dana sees "src/grade.ts:1:8: grade: CRAP 156"

  Scenario: A config file that doesn't exist is an error
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    When Dana runs "oxcrap -c nope.json"
    Then Dana sees:
      """
      No config file at "nope.json".
      """

  Scenario: An option the config doesn't have is an error that lists the ones it does
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "limit": { "crap": 30 } }
      """
    When Dana runs "oxcrap"
    Then Dana sees:
      """
      ".oxcraprc.json" has no option "limit". The options are files, ignorePatterns, limits, counting, coverage, helpUrl.
      """

  Scenario: Files that match nothing are an error
    Given Dana has a file "src/keep.ts" with no functions, which the tests ran none of
    And Dana has a file ".oxcraprc.json":
      """
      { "coverage": "coverage.json", "files": ["lib/**"] }
      """
    When Dana runs "oxcrap"
    Then Dana's check fails
    And Dana sees:
      """
      No files to score: nothing matches "files" in ".oxcraprc.json" that "ignorePatterns" leaves in.
      """
