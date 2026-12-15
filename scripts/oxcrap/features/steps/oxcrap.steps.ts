import { expect } from '@playwright/test';
import { type DataTable, defineParameterType } from 'playwright-bdd';

import { type Covered, SHARES } from '../screenplay/actor.ts';
import { Given, Then, When } from '../screenplay/fixtures.ts';
import {
  theExitCode,
  theOutput,
  theStandardError,
  theStandardOutput,
} from '../screenplay/questions.ts';
import {
  changesAfterTheTests,
  linksTheProject,
  runsTests,
  runsVitest,
  runsTheCheck,
  writesAliasedTable,
  writesFile,
  writesFileWithByteOrderMark,
  writesFileWithNoFunctions,
  writesFunction,
  writesFunctionUnder,
  writesReportWithoutFunctions,
  writesUntestedFunctions,
} from '../screenplay/tasks.ts';

// `{share}`: how much of a file the tests ran, all or none. A step naming any other word matches
// no definition, so running the features fails on it.
defineParameterType({
  name: 'share',
  regexp: new RegExp(SHARES.join('|')),
  transformer: (text: string): Covered => {
    const share = SHARES.find((candidate) => candidate === text);
    if (share === undefined) throw new Error(`"${text}" isn't all or none.`);
    return share;
  },
});

Given(
  '{word} has a function {string} with complexity {int} in {string}',
  ({ actorCalled }, name: string, fn: string, complexity: number, path: string) => {
    actorCalled(name).attemptsTo(writesFunction(path, fn, complexity));
  },
);

Given(
  '{word} has a function {string} with complexity {int} in {string}, which the tests ran {share} of',
  ({ actorCalled }, name: string, fn: string, complexity: number, path: string, share: Covered) => {
    actorCalled(name).attemptsTo(writesFunction(path, fn, complexity), runsTests(path, share));
  },
);

Given(
  '{word} has these functions, which the tests ran none of:',
  ({ actorCalled }, name: string, table: DataTable) => {
    actorCalled(name).attemptsTo(writesUntestedFunctions(table.hashes()));
  },
);

Given(
  '{word} has a file {string} with no functions, which the tests ran {share} of',
  ({ actorCalled }, name: string, path: string, share: Covered) => {
    actorCalled(name).attemptsTo(writesFileWithNoFunctions(path), runsTests(path, share));
  },
);

Given(
  '{word} has a file {string}, which the tests ran {share} of:',
  ({ actorCalled }, name: string, path: string, share: Covered, text: string) => {
    actorCalled(name).attemptsTo(writesFile(path, text), runsTests(path, share));
  },
);

Given(
  '{word} has added a file {string} with no functions since the tests ran',
  ({ actorCalled }, name: string, path: string) => {
    actorCalled(name).attemptsTo(writesFileWithNoFunctions(path), changesAfterTheTests(path));
  },
);

Given(
  '{word} has a file {string} with no functions',
  ({ actorCalled }, name: string, path: string) => {
    actorCalled(name).attemptsTo(writesFileWithNoFunctions(path));
  },
);

Given(
  '{word} has a file {string}:',
  ({ actorCalled }, name: string, path: string, text: string) => {
    actorCalled(name).attemptsTo(writesFile(path, text));
  },
);

Given(
  '{word} has a table {string} of {int} handlers in {string}, behind the alias {string}',
  ({ actorCalled }, name: string, table: string, handlers: number, path: string, alias: string) => {
    actorCalled(name).attemptsTo(writesAliasedTable(table, handlers, path, alias));
  },
);

Given(
  '{word} has a file {string} that starts with a byte-order mark:',
  ({ actorCalled }, name: string, path: string, text: string) => {
    actorCalled(name).attemptsTo(writesFileWithByteOrderMark(path, text));
  },
);

Given(
  '{word} has a function {string} with complexity {int} in {string}, under the comment:',
  (
    { actorCalled },
    name: string,
    fn: string,
    complexity: number,
    path: string,
    comment: string,
  ) => {
    actorCalled(name).attemptsTo(writesFunctionUnder(comment, path, fn, complexity));
  },
);

Given('{word} has a help page {string}', ({ actorCalled }, name: string, path: string) => {
  actorCalled(name).attemptsTo(writesFile(path, '# Help'));
});

Given(
  "{word}'s tests ran {share} of {string}",
  ({ actorCalled }, name: string, share: Covered, path: string) => {
    actorCalled(name).attemptsTo(runsTests(path, share));
  },
);

Given("{word}'s tests ran under Vitest with coverage", ({ actorCalled }, name: string) => {
  actorCalled(name).attemptsTo(runsVitest());
});

Given(
  "{word}'s coverage report for {string} has statements but no functions",
  ({ actorCalled }, name: string, path: string) => {
    actorCalled(name).attemptsTo(writesReportWithoutFunctions(path));
  },
);

Given(
  '{word} has changed {string} since the tests ran',
  ({ actorCalled }, name: string, path: string) => {
    actorCalled(name).attemptsTo(changesAfterTheTests(path));
  },
);

Given(
  '{word} has linked the project as {string} in another folder',
  ({ actorCalled }, name: string, link: string) => {
    actorCalled(name).attemptsTo(linksTheProject(link));
  },
);

When('{word} runs {string}', ({ actorCalled }, name: string, commandLine: string) => {
  actorCalled(name).attemptsTo(runsTheCheck(commandLine));
});

When(
  '{word} runs {string} in {string}',
  ({ actorCalled }, name: string, commandLine: string, folder: string) => {
    actorCalled(name).attemptsTo(runsTheCheck(commandLine, { in: folder }));
  },
);

When(
  '{word} runs {string} in that other folder',
  ({ actorCalled }, name: string, commandLine: string) => {
    actorCalled(name).attemptsTo(runsTheCheck(commandLine, { inTheOtherFolder: true }));
  },
);

Then("{word}'s check fails", ({ actorCalled }, name: string) => {
  expect(actorCalled(name).answer(theExitCode)).toBe(1);
});

Then("{word}'s check passes", ({ actorCalled }, name: string) => {
  expect(actorCalled(name).answer(theExitCode)).toBe(0);
});

Then('{word} sees {string}', ({ actorCalled }, name: string, text: string) => {
  expect(actorCalled(name).answer(theOutput)).toContain(text);
});

Then('{word} sees:', ({ actorCalled }, name: string, text: string) => {
  expect(actorCalled(name).answer(theOutput)).toContain(text);
});

// The whole output, both streams, in the order the run's output is read: standard output, then
// standard error. A scenario that cares which stream a line is on adds a step below that says
// the other stream is empty. A DocString can't end in a newline, so the step adds the one the
// last line ends with.
Then('{word} sees exactly:', ({ actorCalled }, name: string, text: string) => {
  expect(actorCalled(name).answer(theOutput)).toBe(`${text}\n`);
});

Then("{word} doesn't see {string}", ({ actorCalled }, name: string, text: string) => {
  expect(actorCalled(name).answer(theOutput)).not.toContain(text);
});

Then('{word} sees nothing on standard output', ({ actorCalled }, name: string) => {
  expect(actorCalled(name).answer(theStandardOutput)).toBe('');
});

Then('{word} sees nothing on standard error', ({ actorCalled }, name: string) => {
  expect(actorCalled(name).answer(theStandardError)).toBe('');
});
