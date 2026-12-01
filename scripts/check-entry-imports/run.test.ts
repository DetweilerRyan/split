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

    expect(outcome.status).toBe(1);
    expect(outcome.stdout).toEqual([]);
    expect(outcome.stderr).toHaveLength(2);
    expect(outcome.stderr[0]).toMatch(/^app\/page\.tsx imports 'zod' statically/);
  });

  it("fails with the parse error when a module doesn't parse", () => {
    const outcome = run(project({ 'app/page.tsx': 'import {' }));

    expect(outcome.status).toBe(1);
    expect(outcome.stdout).toEqual([]);
    expect(outcome.stderr).toEqual([expect.stringMatching(/^app\/page\.tsx doesn't parse: /)]);
  });
});
