import { defineParameterType } from 'playwright-bdd';

import {
  linkChanges,
  oldLinks,
  phones,
  receiptDetails,
  rememberings,
  roomPagePattern,
  roomWindows,
} from '../screenplay/tasks';

/**
 * Defines the parameter type `{name}`, which matches only one of `words` and gives the step the
 * word it matched. A step that names any other word matches no definition, so running the
 * features fails on it.
 */
function defineWords(name: string, words: readonly string[]): void {
  defineParameterType({
    name,
    regexp: new RegExp(words.join('|')),
    transformer: (text: string): string => {
      const word = words.find((candidate) => candidate === text);
      if (word === undefined) throw new Error(`No ${name} is called "${text}".`);
      return word;
    },
  });
}

defineWords('phone', phones);
defineWords('window', roomWindows);
defineWords('old link', oldLinks);
defineWords('link change', linkChanges);
defineWords('detail', receiptDetails);
defineWords('remembering', rememberings);

/**
 * One of the room's pages beside the room itself, in the table's words: "the People page", "the
 * page that adds someone", or a person's page, such as "Bob's page".
 */
defineParameterType({
  name: 'page',
  regexp: roomPagePattern,
  transformer: (text: string): string => text,
});

/**
 * A person's name as the room shows it: one or more words, each starting with a capital, such as
 * "Big Mac Mia", and the number someone after the first with the name is shown with, such as
 * "Bob 2". It stops before a word in lower case, so "Alice on that phone" gives "Alice".
 */
defineParameterType({
  name: 'name',
  regexp: /[A-Z][\w.]*(?: [A-Z][\w.]*)*(?: [2-9]\d*| 1\d+)?/,
  transformer: (text: string): string => text,
});
