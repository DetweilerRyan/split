#!/usr/bin/env node
// Generates src/domain/money/iso4217.json, the currency codes the app decodes and offers, and
// each one's minor units, from SIX's ISO 4217 List One (current codes) and List Three (historic
// codes), and from historic-minor-units.json beside it, for the withdrawn codes' minor units. It
// keeps every code the file already lists, so a code never stops decoding. Run it from the
// repository root by hand, when SIX publishes a change; nothing runs it automatically. README.md
// beside it says more.
//
// Usage: node scripts/iso4217/iso4217.ts [<list-one.xml> <list-three.xml>]
// With no arguments it downloads both lists from six-group.com. With two, it reads those files.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import {
  HISTORIC_FILE,
  generate,
  previousIn,
  readHistoric,
  readListOne,
  readListThree,
} from './lists.ts';

/** Where SIX publishes the lists. */
const SIX =
  'https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists';

/** The file this writes, from the repository root. */
const FILE = 'src/domain/money/iso4217.json';

/** What to do when a download fails. */
const BY_HAND = 'Download it in a browser, then pass both files as arguments.';

/**
 * The text of SIX's list `name`, fetched with `fetchList`. Throws when it can't be reached, keeping
 * why as its `cause`, or when SIX answers with an error, saying to download it by hand.
 */
export async function download(
  fetchList: (url: string) => Promise<Response>,
  name: string,
): Promise<string> {
  const url = `${SIX}/${name}`;
  const response = await fetchList(url).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`"${url}" couldn't be reached: ${reason}. ${BY_HAND}`, { cause: error });
  });
  if (!response.ok) {
    throw new Error(`"${url}" answered "${String(response.status)}". ${BY_HAND}`);
  }
  return response.text();
}

async function lists(args: readonly string[]): Promise<readonly [string, string]> {
  if (args.length === 0) {
    return [await download(fetch, 'list-one.xml'), await download(fetch, 'list-three.xml')];
  }
  const [one, three] = args;
  if (args.length !== 2 || one === undefined || three === undefined) {
    throw new Error('Pass no arguments, or the paths of List One and List Three, in that order.');
  }
  return [readFileSync(one, 'utf8'), readFileSync(three, 'utf8')];
}

async function main(args: readonly string[]): Promise<void> {
  const [one, three] = await lists(args);
  if (!existsSync(HISTORIC_FILE)) {
    throw new Error(`${HISTORIC_FILE} is missing. Run this from the repository root.`);
  }
  const historic = readHistoric(readFileSync(HISTORIC_FILE, 'utf8'));
  const previous = previousIn(existsSync(FILE) ? readFileSync(FILE, 'utf8') : undefined);
  const { text, kept, added, changed } = generate(
    readListOne(one),
    readListThree(three),
    historic,
    previous,
  );
  writeFileSync(FILE, text);
  console.log(`Wrote ${FILE}.`);
  console.log(`Added: ${added.length === 0 ? 'none' : added.join(' ')}.`);
  console.log(
    `Kept, though neither list holds them: ${kept.length === 0 ? 'none' : kept.join(' ')}.`,
  );
  const changes = changed.map(({ code, from, to }) => `${code} ${from} to ${to}`);
  console.log(`Minor units changed: ${changes.length === 0 ? 'none' : changes.join(', ')}.`);
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
