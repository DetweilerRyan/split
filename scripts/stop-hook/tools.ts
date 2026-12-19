// The tools run.ts is given when the hook runs for real: git, rev-dep, the formatters, npm, Vitest,
// oxCrap and the file system. Its tests give fakes instead.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { atStop, finished, formatted, gated, importersOf, passed, wasGated } from './changes.ts';
import { command, ownFolder } from './command.ts';
import { oxcrap, scoredIn } from './crap.ts';
import { format } from './format.ts';
import type { Tools } from './run.ts';
import { vitest } from './vitest.ts';

export const tools: Tools = {
  changes: { atStop, formatted, passed, gated, finished, wasGated },
  format,
  lookup: (root) => ({
    exists: (file) => existsSync(join(root, file)),
    filesIn: (folder) => (existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : []),
    importersOf: (file) => importersOf(root, file),
    scoredBy: scoredIn(root),
  }),
  npm: (root, script) => command('npm', ['run', script, '--silent'], root),
  vitest,
  oxcrap,
  folder: ownFolder,
  remove: (folder) => rmSync(folder, { force: true, recursive: true }),
  readJson: (path): unknown =>
    // Stryker disable next-line StringLiteral: with no encoding it reads bytes, which JSON.parse reads as UTF-8 too, so no result differs. Only JSON.parse's type needs it.
    existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined,
  realpath: (path) => realpathSync(path),
};
