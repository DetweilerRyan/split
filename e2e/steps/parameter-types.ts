import { defineParameterType } from 'playwright-bdd';
import { oldLinks, phones, receiptDetails, roomWindows } from '../screenplay/tasks';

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
defineWords('detail', receiptDetails);
