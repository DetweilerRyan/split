import { describe, expect, it } from 'vitest';
import type { Project } from './modules.ts';
import { run } from './run.ts';

/** A project held in memory: each file's path from the root, and its text. */
function project(files: Readonly<Record<string, string>>): Project {
  const paths = Object.keys(files);
  return {
    filesUnder: (folder) => paths.filter((path) => path.startsWith(`${folder}/`)),
    isFile: (path) => path in files,
    read: (path) => files[path] ?? '',
  };
}

/** The error for app/page.tsx importing the package `specifier` statically. */
function refusal(specifier: string) {
  return (
    `app/page.tsx imports '${specifier}' statically, so it loads before the Temporal polyfill. ` +
    'Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill ' +
    'first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, ' +
    'stylesheets, each other and the modules scripts/check-entry-imports/rules.ts allows.'
  );
}

describe('run', () => {
  it('passes with a count of the modules it checked', () => {
    expect(
      run(project({ 'app/page.tsx': "import { A } from './RoomApp';", 'app/RoomApp.tsx': '' })),
    ).toEqual({
      status: 0,
      stdout: ['None of the 2 modules loaded before the Temporal polyfill imports app code.'],
      stderr: [],
    });
  });

  it('fails with an error for each problem', () => {
    const outcome = run(project({ 'app/page.tsx': "import 'zod';\nimport 'other';" }));

    expect(outcome).toEqual({
      status: 1,
      stdout: [],
      stderr: [refusal('zod'), refusal('other')],
    });
  });

  it("fails with the parse error when a module doesn't parse", () => {
    expect(run(project({ 'app/page.tsx': 'import {' }))).toEqual({
      status: 1,
      stdout: [],
      // The rest of the line is oxc-parser's own message.
      stderr: [expect.stringMatching(/^app\/page\.tsx doesn't parse: .+$/)],
    });
  });
});
